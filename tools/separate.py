#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""把复古套色插画自动拆成「印版层」。

用法（在任意目录）：
    python tools/separate.py --input <插画路径> --slug <plate-slug> \
        [--out assets/layers/<slug>] [--inks 5] [--paper "#F2EEE4"] \
        [--min-area N] [--seed 0]

默认 5 版 = 固定五类语义印版（meta.inks 固定顺序 = 网页叠版顺序 ink-0 最底 → ink-4 最顶）：
    index 0  name=奶油黄  kind=cream      （黄 / 亮光）
    index 1  name=鼠尾草  kind=sage       （绿）
    index 2  name=雾蓝    kind=haze       （中等蓝 / 青蓝）
    index 3  name=朱砂    kind=vermilion  （红 / 橙红）
    index 4  name=靛墨    kind=ink        （深色 / 墨 / 深蓝黑）
分色流程：先按色相/明度/彩度为五类各选种子并保留红色小簇，再在 CIELAB 做受约束硬 EM；
纸色 #F2EEE4 不参与自由聚类，只有与纸色 ΔE76 <= PAPER_TOL(12) 且比任何油墨更近的
像素才归为纸色留白（plate-3 夜航电车因此不会把月亮/车窗当纸色，奶油黄得以保留）。
--inks 非 5 时退回通用 KMeans 自动分色 + 自动中文名（旧行为，不保证五类齐全）。

输出（写入 --out；省略时默认 <项目>/assets/layers/<slug>）：
    meta.json      印版元数据（尺寸、纸色、各版 kind/name/hex/覆盖率/像素数/文件、还原误差、投影参数）
    ink-<i>.png    第 i 块印版，RGBA：RGB=该油墨纯色，A=覆盖度 0-255；与输入同尺寸
    shadow-<i>.png 与 ink-<i>.png 同尺寸、不留边的柔和投影贴图：RGB=黑，A=投影透明度
    preview.jpg    按纸色 + 各印版（i 从小到大叠放）合成的还原图，不含投影

叠加约定：
    ink-0 在墨层最底下，ink-(n-1) 在最上面；网页按 index 升序叠在纸色上即可。
    抗锯齿软边用「有顺序的覆盖度」换算成各层 alpha，因此预览/网页用普通 alpha 合成
    就能还原软边处的混色，且纸色像素永远不会沾上油墨（细文字不会被软边糊掉）。

清理：
    默认只清油墨标签：阈值 ≈ H*W/16000（12-160px），清除墨层碎点；长细线因连通域
    面积够大仍保留。纸色留白不清理（纸屑不脏印版，还能保住最细的小字笔画）。
    --min-area N 可手动让所有标签（含纸色）统一用 N；--min-area 0 关闭清理。

覆盖率：
    alpha >= 128 的像素数 / 总像素数（meta 中 coverage_threshold=128）。
    软边有序叠印会让下层在边界处保持不透明，因此各版覆盖率之和不等于 1；
    纸色区域（所有 ink 的 alpha 都为 0）约占画面其余部分。
"""
from __future__ import annotations

import argparse
import json
import math
import re
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageOps
from scipy import ndimage as ndi
from sklearn.cluster import KMeans

# ----------------------------- 可调常量 -----------------------------
DEFAULT_INKS = 5
DEFAULT_PAPER = "#F2EEE4"
SAMPLE_SIZE = 30000          # KMeans 抽样像素数
KMEANS_N_INIT = 8
CHROMA_BOOST = 1.30          # 油墨彩度校正（避免灰扑扑）
LIGHT_CONTRAST = 1.06        # 明度对比校正
DARK_DEEPEN = 0.60           # L<50 的暗色再压深比例
INK_MIN_AREA_DIVISOR = 16000     # 自动油墨阈值 = round(H*W / 16000)，夹在 [12, 160]（清墨层碎点）
INK_MIN_AREA_BOUNDS = (12, 160)
COVERAGE_THRESHOLD = 128
# 投影基础参数（按 max(H, W) / 1024 放大）
SHADOW_BLUR_BASE = 5.0
SHADOW_OFFSET_BASE = (2, 5)  # (dx, dy) 向右下
SHADOW_OPACITY = 0.32

# 默认 5 块印版的固定语义类别与叠放顺序（ink-0 最底 → ink-4 最顶）
# 与网页 js/main.js 的 KIND_ORDER（cream→sage→haze→vermilion→ink）保持一致
CANONICAL_INKS = (
    ("cream", "奶油黄"),      # 黄 / 亮光
    ("sage", "鼠尾草"),       # 绿
    ("haze", "雾蓝"),         # 中等蓝 / 青蓝
    ("vermilion", "朱砂"),    # 红 / 橙红
    ("ink", "靛墨"),          # 深色 / 墨 / 深蓝黑
)
PAPER_TOL = 12.0             # 与纸色 Lab ΔE76 <= 此值且比任何油墨更近，才归为纸色留白
SEMANTIC_EM_ITERS = 12
SEMANTIC_SEED_MIN = 20       # 语义种子少于该数量时用兜底色
SEMANTIC_FALLBACK_LAB = np.array(
    [
        [85.0, -2.0, 32.0],   # 0 cream
        [60.0, -10.0, 14.0],  # 1 sage
        [62.0, -7.0, -8.0],   # 2 haze
        [55.0, 42.0, 32.0],   # 3 vermilion
        [26.0, -4.0, -3.0],   # 4 ink
    ],
    dtype=np.float32,
)


# ----------------------------- 颜色空间 -----------------------------
_SRGB_TO_XYZ = np.array(
    [
        [0.4124564, 0.3575761, 0.1804375],
        [0.2126729, 0.7151522, 0.0721750],
        [0.0193339, 0.1191920, 0.9503041],
    ],
    dtype=np.float32,
)
_XYZ_TO_SRGB = np.linalg.inv(_SRGB_TO_XYZ).astype(np.float32)
_D65 = np.array([0.95047, 1.0, 1.08883], dtype=np.float32)


def srgb_to_linear(c: np.ndarray) -> np.ndarray:
    c = np.asarray(c, dtype=np.float32)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4).astype(np.float32)


def linear_to_srgb(c: np.ndarray) -> np.ndarray:
    c = np.asarray(c, dtype=np.float32)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * np.power(np.clip(c, 0.0, None), 1 / 2.4) - 0.055).astype(
        np.float32
    )


def rgb_to_lab(rgb: np.ndarray) -> np.ndarray:
    """sRGB [0,1] -> CIELAB (D65)。"""
    lin = srgb_to_linear(rgb)
    xyz = (lin @ _SRGB_TO_XYZ.T) / _D65
    f = np.where(xyz > 0.008856, np.cbrt(np.clip(xyz, 1e-12, None)), 7.787 * xyz + 16 / 116)
    out = np.stack(
        [116.0 * f[..., 1] - 16.0, 500.0 * (f[..., 0] - f[..., 1]), 200.0 * (f[..., 1] - f[..., 2])],
        axis=-1,
    )
    return out.astype(np.float32)


def lab_to_linear_rgb(lab: np.ndarray) -> np.ndarray:
    lab = np.asarray(lab, dtype=np.float32)
    L, a, b = lab[..., 0], lab[..., 1], lab[..., 2]
    fy = (L + 16.0) / 116.0
    fx = fy + a / 500.0
    fz = fy - b / 200.0
    f = np.stack([fx, fy, fz], axis=-1)
    xyz = np.where(f > 0.206897, f**3, (f - 16.0 / 116.0) / 7.787) * _D65
    return (xyz @ _XYZ_TO_SRGB.T).astype(np.float32)


def lab_to_rgb(lab: np.ndarray) -> np.ndarray:
    """CIELAB -> sRGB [0,1]（裁切到色域）。"""
    return np.clip(linear_to_srgb(np.clip(lab_to_linear_rgb(lab), 0.0, 1.0)), 0.0, 1.0).astype(np.float32)


def rgb_to_hex(rgb_u8) -> str:
    r, g, b = (int(v) for v in rgb_u8)
    return f"#{r:02X}{g:02X}{b:02X}"


def parse_hex_color(value: str) -> np.ndarray:
    m = re.fullmatch(r"#?([0-9a-fA-F]{6})", value.strip())
    if not m:
        raise ValueError(f"无效颜色 {value!r}，请用 #RRGGBB")
    h = m.group(1)
    return np.array([int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)], dtype=np.float32)


def delta_e_76(lab1: np.ndarray, lab2: np.ndarray) -> np.ndarray:
    return np.sqrt(((lab1 - lab2) ** 2).sum(axis=-1))


def delta_e_ciede2000(lab1: np.ndarray, lab2: np.ndarray) -> np.ndarray:
    """CIEDE2000（Sharma 2005 标准式），向量化实现。"""
    lab1 = np.asarray(lab1, dtype=np.float64)
    lab2 = np.asarray(lab2, dtype=np.float64)
    L1, a1, b1 = lab1[..., 0], lab1[..., 1], lab1[..., 2]
    L2, a2, b2 = lab2[..., 0], lab2[..., 1], lab2[..., 2]

    C1 = np.hypot(a1, b1)
    C2 = np.hypot(a2, b2)
    Cbar = 0.5 * (C1 + C2)
    Cbar7 = np.power(Cbar, 7)
    G = 0.5 * (1.0 - np.sqrt(Cbar7 / (Cbar7 + 25.0**7 + 1e-30)))
    a1p = (1.0 + G) * a1
    a2p = (1.0 + G) * a2
    C1p = np.hypot(a1p, b1)
    C2p = np.hypot(a2p, b2)
    h1p = np.degrees(np.arctan2(b1, a1p)) % 360.0
    h2p = np.degrees(np.arctan2(b2, a2p)) % 360.0
    h1p = np.where(C1p < 1e-12, 0.0, h1p)
    h2p = np.where(C2p < 1e-12, 0.0, h2p)

    dLp = L2 - L1
    dCp = C2p - C1p
    zero_c = C1p * C2p < 1e-24
    dh = h2p - h1p
    dhp = np.where(zero_c, 0.0, np.where(dh > 180.0, dh - 360.0, np.where(dh < -180.0, dh + 360.0, dh)))
    dHp = 2.0 * np.sqrt(C1p * C2p) * np.sin(np.radians(dhp) / 2.0)

    Lbarp = 0.5 * (L1 + L2)
    Cbarp = 0.5 * (C1p + C2p)
    hsum = h1p + h2p
    habs = np.abs(h1p - h2p)
    hbarp = np.where(
        zero_c,
        hsum,
        np.where(
            habs <= 180.0,
            0.5 * hsum,
            np.where(hsum < 360.0, 0.5 * (hsum + 360.0), 0.5 * (hsum - 360.0)),
        ),
    )

    T = (
        1.0
        - 0.17 * np.cos(np.radians(hbarp - 30.0))
        + 0.24 * np.cos(np.radians(2.0 * hbarp))
        + 0.32 * np.cos(np.radians(3.0 * hbarp + 6.0))
        - 0.20 * np.cos(np.radians(4.0 * hbarp - 63.0))
    )
    dtheta = 30.0 * np.exp(-(((hbarp - 275.0) / 25.0) ** 2))
    Cbarp7 = np.power(Cbarp, 7)
    Rc = 2.0 * np.sqrt(Cbarp7 / (Cbarp7 + 25.0**7 + 1e-30))
    Sl = 1.0 + 0.015 * (Lbarp - 50.0) ** 2 / np.sqrt(20.0 + (Lbarp - 50.0) ** 2)
    Sc = 1.0 + 0.045 * Cbarp
    Sh = 1.0 + 0.015 * Cbarp * T
    Rt = -np.sin(np.radians(2.0 * dtheta)) * Rc
    val = (dLp / Sl) ** 2 + (dCp / Sc) ** 2 + (dHp / Sh) ** 2 + Rt * (dCp / Sc) * (dHp / Sh)
    return np.sqrt(np.clip(val, 0.0, None))


# ----------------------------- 油墨审美与命名 -----------------------------
def _fit_lab_gamut(L2: float, C2: float, h: float) -> np.ndarray:
    """固定 L 与色相，彩度超 sRGB 色域时逐步回退。"""
    L2 = float(np.clip(L2, 5.0, 96.0))
    C2 = float(max(C2, 0.0))
    for _ in range(32):
        cand = np.array([L2, C2 * math.cos(h), C2 * math.sin(h)], dtype=np.float32)
        lin = lab_to_linear_rgb(cand)
        if lin.min() >= -1e-3 and lin.max() <= 1.0 + 1e-3:
            return cand
        C2 *= 0.92
    return np.array([L2, C2 * math.cos(h), C2 * math.sin(h)], dtype=np.float32)


def adjust_ink_lab(center_lab: np.ndarray, kind: str | None = None) -> np.ndarray:
    """按印刷审美微调质心：提彩度、轻压暗部，保持色相；超色域时回退彩度。

    kind 为语义五类之一时按类别做校正：雾蓝/鼠尾草保证最低彩度并略拉回色相，
    朱砂保证足够红度，靛墨适度压深但不过黑；kind=None 为通用模式。
    """
    L, a, b = (float(v) for v in center_lab)
    C = math.hypot(a, b)
    h = math.atan2(b, a)
    hd = math.degrees(h) % 360.0

    if kind is None:
        L2 = 50.0 + (L - 50.0) * LIGHT_CONTRAST
        if L < 50.0:
            L2 -= (50.0 - L2) * DARK_DEEPEN
        L2 = float(np.clip(L2, 8.0, 94.0))
        if C <= 2.5:
            return np.array([L2, a, b], dtype=np.float32)
        return _fit_lab_gamut(L2, min(C * CHROMA_BOOST, 120.0), h)

    if C <= 2.5:
        # 极少数近中性色：保留中性，仅做轻微明度对比
        return np.array([float(np.clip(50.0 + (L - 50.0) * 1.04, 8.0, 92.0)), a, b], dtype=np.float32)

    if kind == "ink":
        L2 = float(np.clip(L * 0.88, 8.0, 42.0))
        return _fit_lab_gamut(L2, C * 1.28, h)
    if kind == "cream":
        L2 = float(np.clip(50.0 + (L - 50.0) * 1.03, 60.0, 88.5))
        return _fit_lab_gamut(L2, C * 1.26, h)
    if kind == "haze":
        L2 = float(np.clip(50.0 + (L - 50.0) * 1.03, 24.0, 88.0))
        C2 = max(C * 1.25, 10.0)
        if 175.0 <= hd < 214.0:
            hd = hd + (220.0 - hd) * 0.45  # 偏青灰的蓝往雾蓝拉一点
        return _fit_lab_gamut(L2, C2, math.radians(hd))
    if kind == "sage":
        L2 = float(np.clip(50.0 + (L - 50.0) * 1.03, 25.0, 82.0))
        C2 = max(C * 1.30, 11.5)
        if 150.0 <= hd < 178.0:
            hd = hd + (140.0 - hd) * 0.55  # 偏蓝灰的绿拉回鼠尾草绿
        return _fit_lab_gamut(L2, C2, math.radians(hd))
    if kind == "vermilion":
        L2 = float(np.clip(50.0 + (L - 50.0) * 1.03, 30.0, 82.0))
        C2 = max(C * 1.34, 46.0)
        if 40.0 < hd < 95.0:
            hd = hd + (34.0 - hd) * 0.75  # 偏橙/黄橙往朱砂红拉一点
        return _fit_lab_gamut(L2, C2, math.radians(hd))
    return _fit_lab_gamut(50.0 + (L - 50.0) * 1.04, C * 1.30, h)


def default_ink_name(lab: np.ndarray) -> str:
    """按色相角、彩度与明度给一个默认中文名（主线可再改）。"""
    L, a, b = (float(v) for v in lab)
    C = math.hypot(a, b)
    h = math.degrees(math.atan2(b, a)) % 360.0
    if L < 44.0:
        if C < 9.0:
            return "墨"
        if 70.0 <= h < 170.0:
            return "墨绿" if C >= 20.0 else "墨"
        if 170.0 <= h < 260.0:
            return "靛墨"
        if 35.0 <= h < 70.0:
            return "赭墨"
        if h < 35.0 or h >= 330.0:
            return "绛墨"
        return "墨"
    if C < 9.0:
        return "米白" if L >= 78.0 else "灰"
    if h < 35.0 or h >= 340.0:
        return "朱砂" if L < 68.0 else "珊瑚红"
    if h < 62.0:
        return "琥珀橙" if L >= 58.0 else "赭石"
    if h < 102.0:
        if L >= 64.0:
            if C < 45.0:
                return "奶油黄"
            return "金盏黄" if h >= 88.0 else "琥珀黄"
        if C < 40.0:
            return "鼠尾草" if h >= 92.0 else "卡其"
        return "赭黄"
    if h < 150.0:
        return "鼠尾草" if L >= 55.0 else "橄榄绿"
    if h < 190.0:
        return "鼠尾草" if L >= 62.0 else "松绿"
    if h < 260.0:
        if L >= 75.0:
            return "天青"
        if L < 44.0:
            return "靛蓝"
        return "雾蓝" if C < 28.0 else "钴蓝"
    if h < 310.0:
        return "黛紫" if L < 60.0 else "藕荷"
    return "梅子红" if L < 55.0 else "豆沙红"


def make_unique_names(names: list[str]) -> list[str]:
    seen: dict[str, int] = {}
    out: list[str] = []
    for n in names:
        seen[n] = seen.get(n, 0) + 1
        out.append(n if seen[n] == 1 else f"{n} {seen[n]}")
    return out


# ----------------------------- 聚类与清理 -----------------------------
def sample_lab_pixels(lab: np.ndarray, seed: int, max_samples: int = SAMPLE_SIZE) -> np.ndarray:
    h, w, _ = lab.shape
    n = h * w
    step = max(1, int(math.sqrt(n / 100000.0)))
    pool = lab[::step, ::step].reshape(-1, 3)
    if len(pool) < 2:
        pool = lab.reshape(-1, 3)
    if len(pool) > max_samples:
        rng = np.random.default_rng(seed)
        idx = rng.choice(len(pool), size=max_samples, replace=False)
        pool = pool[idx]
    return np.ascontiguousarray(pool, dtype=np.float32)


def pick_paper_cluster(centers: np.ndarray, paper_lab: np.ndarray) -> int:
    """纸色簇：最接近 --paper，同时偏好高亮、低彩度。"""
    L = centers[:, 0]
    C = np.hypot(centers[:, 1], centers[:, 2])
    dist = np.linalg.norm(centers - paper_lab[None, :], axis=1)
    score = dist + 0.25 * C + 0.40 * np.maximum(0.0, 55.0 - L)
    return int(np.argmin(score))


def clean_small_components(labels: np.ndarray, unary: np.ndarray, min_areas, max_passes: int = 15) -> np.ndarray:
    """移除面积小于阈值的 8 连通域，像素并入 8 邻域里最多的相邻标签（颜色距离作平票裁决）。

    min_areas 可为整数（所有标签统一阈值）或按标签的序列；包含纸色标签。
    1px 细线因连通域面积够大而保留；纸色标签单独用较小阈值，短笔画小字不会被清掉。
    """
    labels = labels.astype(np.int32).copy()
    nlab = unary.shape[-1]
    h, w = labels.shape
    if np.isscalar(min_areas):
        min_areas = [int(min_areas)] * nlab
    else:
        min_areas = [int(v) for v in min_areas]
    if max(min_areas) <= 1:
        return labels
    unorm = unary / (unary.max(axis=-1, keepdims=True) + 1e-6)
    structure = np.ones((3, 3), dtype=int)
    offsets = [(dy, dx) for dy in (-1, 0, 1) for dx in (-1, 0, 1) if not (dy == 0 and dx == 0)]
    for _ in range(max_passes):
        changed = 0
        for j in range(nlab):
            min_area = min_areas[j]
            mask = labels == j
            if min_area <= 1 or not mask.any():
                continue
            comp, _ = ndi.label(mask, structure=structure)
            sizes = np.bincount(comp.ravel())
            small = sizes < min_area
            small[0] = False
            if not small.any():
                continue
            rm = small[comp] & mask
            ys, xs = np.nonzero(rm)
            if len(ys) == 0:
                continue
            counts = np.zeros((len(ys), nlab), dtype=np.float32)
            for dy, dx in offsets:
                yn = np.clip(ys + dy, 0, h - 1)
                xn = np.clip(xs + dx, 0, w - 1)
                ln = labels[yn, xn]
                for q in range(nlab):
                    counts[:, q] += (ln == q)
            counts[:, j] = 0.0  # 不能留在原标签
            score = counts - 0.5 * unorm[ys, xs]
            best = score.argmax(axis=1)
            labels[ys, xs] = best
            changed += len(ys)
        if changed == 0:
            break
    return labels


# ----------------------------- 五类语义分色 -----------------------------
def _seed_semantic_centers(samples: np.ndarray, paper_lab: np.ndarray) -> tuple[np.ndarray, list[int]]:
    """按色相/明度/彩度给五类油墨各找一组种子像素，返回加权均值中心与种子数。

    红色（朱砂）用彩度平方加权，避免被少量暗红/棕红拉灰；接近纸色的像素不作为油墨种子。
    """
    L, a, b = samples[:, 0], samples[:, 1], samples[:, 2]
    C = np.hypot(a, b)
    h = np.degrees(np.arctan2(b, a)) % 360.0
    dP = np.linalg.norm(samples - paper_lab[None, :], axis=1)
    not_paper = dP > PAPER_TOL
    masks = (
        not_paper & (h >= 62.0) & (h < 102.0) & (b >= 12.0) & (L >= 62.0) & (C >= 12.0),      # 0 奶油黄
        not_paper & (h >= 100.0) & (h < 175.0) & (a <= -2.0) & (C >= 5.0) & (L >= 28.0) & (L <= 82.0),  # 1 鼠尾草
        not_paper & (h >= 168.0) & (h < 265.0) & (C >= 4.0) & (L >= 30.0) & (L <= 88.0),      # 2 雾蓝
        not_paper & ((h < 52.0) | (h >= 340.0)) & (a >= 10.0) & (C >= 18.0) & (L >= 28.0) & (L <= 82.0),  # 3 朱砂
        L <= 36.0,                                                                             # 4 靛墨
    )
    centers = SEMANTIC_FALLBACK_LAB.copy()
    counts: list[int] = []
    for i, m in enumerate(masks):
        n = int(m.sum())
        counts.append(n)
        if n >= SEMANTIC_SEED_MIN:
            w = (C[m] ** 2).astype(np.float64) if i == 3 else None
            centers[i] = np.average(samples[m], axis=0, weights=w).astype(np.float32)
    return centers, counts


def fit_semantic_centers(samples: np.ndarray, paper_lab: np.ndarray) -> tuple[np.ndarray, list[int]]:
    """种子初始化 + 受约束的硬 EM：五类油墨中心可动，纸色固定且只接收 ΔE<=PAPER_TOL 的像素。"""
    centers, counts = _seed_semantic_centers(samples, paper_lab)
    dP = np.linalg.norm(samples - paper_lab[None, :], axis=1)
    paper_cost = np.where(dP <= PAPER_TOL, dP * dP, 1e12).astype(np.float32)
    for _ in range(SEMANTIC_EM_ITERS):
        d2 = ((samples[:, None, :] - centers[None, :, :]) ** 2).sum(axis=-1)
        cost = np.concatenate([d2, paper_cost[:, None]], axis=1)
        lb = cost.argmin(axis=1)
        new = centers.copy()
        for c in range(5):
            m = lb == c
            if int(m.sum()) >= SEMANTIC_SEED_MIN:
                new[c] = samples[m].mean(axis=0)
        delta = float(np.abs(new - centers).max())
        centers = new
        if delta < 0.02:
            break
    return centers, counts


def separate_image_semantic5(
    img_u8: np.ndarray,
    paper_u8: np.ndarray,
    seed: int = 0,
    min_area: int | None = None,
) -> dict:
    """固定五类语义印版：奶油黄 / 雾蓝 / 鼠尾草 / 朱砂 / 靛墨 + 纸色留白。"""
    h, w, _ = img_u8.shape
    img_rgb = img_u8.astype(np.float32) / 255.0
    lab = rgb_to_lab(img_rgb)
    paper_rgb = paper_u8.astype(np.float32) / 255.0
    paper_lab = rgb_to_lab(paper_rgb)

    samples = sample_lab_pixels(lab, seed)
    centers, seed_counts = fit_semantic_centers(samples, paper_lab)

    flat_lab = lab.reshape(-1, 3)
    d2 = ((flat_lab[:, None, :] - centers[None, :, :]) ** 2).sum(axis=-1)
    dP = np.linalg.norm(flat_lab - paper_lab[None, :], axis=1)
    paper_eligible = dP <= PAPER_TOL
    cost = np.concatenate([d2, np.where(paper_eligible, dP * dP, 1e12)[:, None]], axis=1)
    labels = cost.argmin(axis=1).astype(np.int32).reshape(h, w)
    unary = np.concatenate([d2, (dP * dP)[:, None]], axis=1).astype(np.float32).reshape(h, w, 6)
    del d2, cost, dP

    paper_label = 5
    entries = []
    for ci, (kind, name) in enumerate(CANONICAL_INKS):
        adj_lab = adjust_ink_lab(centers[ci], kind=kind)
        rgb_f = lab_to_rgb(adj_lab)
        rgb_u8 = np.clip(np.round(rgb_f * 255.0), 0, 255).astype(np.uint8)
        entries.append({"cluster": ci, "kind": kind, "name": name, "lab": adj_lab, "rgb_u8": rgb_u8})

    if min_area is None:
        ink_area = int(np.clip(round(h * w / INK_MIN_AREA_DIVISOR), *INK_MIN_AREA_BOUNDS))
        thresholds = [ink_area] * 5 + [0]
        min_area_meta = {"paper": 0, "ink": ink_area}
    else:
        min_area = max(0, int(min_area))
        thresholds = [min_area] * 6
        min_area_meta = {"paper": min_area, "ink": min_area}

    result = _assemble_result(
        img_u8=img_u8,
        lab=lab,
        paper_u8=paper_u8,
        labels=labels,
        unary=unary,
        paper_label=paper_label,
        entries=entries,
        thresholds=thresholds,
        min_area_meta=min_area_meta,
        separation="semantic-5",
    )
    result["paper_tolerance"] = PAPER_TOL
    result["seed_counts"] = seed_counts
    return result


# ----------------------------- 软边 alpha -----------------------------
def soft_edge_alphas(
    labels: np.ndarray,
    ink_colors: np.ndarray,
    label_to_ink: np.ndarray,
    paper_label: int,
    paper_rgb: np.ndarray,
    img_rgb: np.ndarray,
) -> np.ndarray:
    """返回 (K, H, W) uint8 alpha。

    仅在 1px 边界带内，把墨色像素颜色投影到「自身色—相邻标签色」线段上取得两者权重；
    纸色标签像素始终保持纯纸（不加墨）。再按 ink-0→最底、ink-(K-1)→最顶 的顺序换算成
    每层 alpha，使得普通 alpha 叠加结果 = 纸*纸权重 + 各墨*墨权重。
    """
    h, w = labels.shape
    n_ink = ink_colors.shape[0]
    n_clusters = len(label_to_ink)
    palette = np.zeros((n_clusters, 3), dtype=np.float32)
    for j in range(n_clusters):
        ink_idx = int(label_to_ink[j])
        palette[j] = paper_rgb if ink_idx < 0 else ink_colors[ink_idx]

    alphas = np.zeros((n_ink, h, w), dtype=np.uint8)
    ink_of_pixel = label_to_ink[labels]
    for j in range(n_ink):
        alphas[j][ink_of_pixel == j] = 255
    if n_ink == 0:
        return alphas

    mx = ndi.maximum_filter(labels, size=3, mode="nearest")
    mn = ndi.minimum_filter(labels, size=3, mode="nearest")
    ys, xs = np.nonzero(mx != mn)
    if len(ys) == 0:
        return alphas

    self_lab = labels[ys, xs]
    pix = img_rgb[ys, xs].astype(np.float32)
    self_col = palette[self_lab]
    best_res = ((pix - self_col) ** 2).sum(axis=1)
    best_partner = np.full(len(ys), -1, dtype=np.int32)
    best_t = np.zeros(len(ys), dtype=np.float32)

    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            if dy == 0 and dx == 0:
                continue
            yn = np.clip(ys + dy, 0, h - 1)
            xn = np.clip(xs + dx, 0, w - 1)
            ln = labels[yn, xn]
            idx = np.nonzero(ln != self_lab)[0]
            if len(idx) == 0:
                continue
            c0 = self_col[idx]
            c1 = palette[ln[idx]]
            v = c1 - c0
            denom = (v * v).sum(axis=1)
            t = ((pix[idx] - c0) * v).sum(axis=1) / np.maximum(denom, 1e-8)
            t = np.clip(t, 0.0, 1.0)
            pred = c0 + t[:, None] * v
            res = ((pix[idx] - pred) ** 2).sum(axis=1)
            better = res < best_res[idx] - 1e-12
            upd = idx[better]
            best_res[upd] = res[better]
            best_partner[upd] = ln[idx][better]
            best_t[upd] = t[better]

    n = len(ys)
    W = np.zeros((n, n_ink + 1), dtype=np.float32)  # 末列是纸
    self_ink = label_to_ink[self_lab]
    is_paper_self = self_ink < 0
    t = np.where(is_paper_self, 0.0, best_t).astype(np.float32)
    base = 1.0 - t
    rows = np.arange(n)
    ink_rows = np.nonzero(~is_paper_self)[0]
    if len(ink_rows):
        W[ink_rows, self_ink[ink_rows]] += base[ink_rows]
    paper_rows = np.nonzero(is_paper_self)[0]
    if len(paper_rows):
        W[paper_rows, n_ink] = 1.0
    has_partner = (best_partner >= 0) & (~is_paper_self) & (t > 0.0)
    if has_partner.any():
        pr = np.nonzero(has_partner)[0]
        partner_ink = label_to_ink[best_partner[pr]]
        target_col = np.where(partner_ink >= 0, partner_ink, n_ink)
        W[pr, target_col] += t[pr]
    W /= np.maximum(W.sum(axis=1, keepdims=True), 1e-9)

    # 有顺序的覆盖度：从上往下 a_j = w_j / (1 - sum_{q>j} w_q)
    A = np.zeros((n, n_ink), dtype=np.float32)
    above = np.zeros(n, dtype=np.float32)
    for j in range(n_ink - 1, -1, -1):
        denom = 1.0 - above
        a = np.where(denom > 1e-4, W[:, j] / np.maximum(denom, 1e-4), 0.0)
        A[:, j] = np.clip(a, 0.0, 1.0)
        above += W[:, j]

    for j in range(n_ink):
        alphas[j][ys, xs] = np.round(A[:, j] * 255.0).astype(np.uint8)
    return alphas


# ----------------------------- 输出 -----------------------------
def make_shadow_rgba(alpha_u8: np.ndarray, blur_px: float, dx: int, dy: int, opacity: float) -> np.ndarray:
    """同尺寸不留边的投影：mask -> 高斯模糊 -> 右下平移 -> 黑底 RGBA（alpha 已含不透明度）。"""
    h, w = alpha_u8.shape
    a = alpha_u8.astype(np.float32) / 255.0
    blurred = ndi.gaussian_filter(a, sigma=blur_px, mode="constant", cval=0.0)
    shifted = np.zeros_like(blurred)
    if dy > 0 and dx > 0:
        shifted[dy:, dx:] = blurred[: h - dy, : w - dx]
    elif dy >= 0 and dx >= 0:
        shifted[dy:, dx:] = blurred[: h - dy if dy else h, : w - dx if dx else w]
    else:
        # 兜底：允许任意方向的整数平移
        ys_src = slice(max(0, -dy), h - max(0, dy))
        xs_src = slice(max(0, -dx), w - max(0, dx))
        ys_dst = slice(max(0, dy), h - max(0, -dy))
        xs_dst = slice(max(0, dx), w - max(0, -dx))
        shifted[ys_dst, xs_dst] = blurred[ys_src, xs_src]
    out = np.zeros((h, w, 4), dtype=np.uint8)
    out[..., 3] = np.clip(np.round(shifted * opacity * 255.0), 0, 255).astype(np.uint8)
    return out


def composite_over_paper(alphas: np.ndarray, ink_rgb_u8: np.ndarray, paper_rgb_u8: np.ndarray) -> np.ndarray:
    """按 index 升序叠放（0 最底），精确复刻网页普通 alpha 合成。"""
    h, w = alphas.shape[1:]
    img = np.empty((h, w, 3), dtype=np.float32)
    img[:] = paper_rgb_u8.astype(np.float32)
    for j in range(alphas.shape[0]):
        a = alphas[j].astype(np.float32) / 255.0
        col = ink_rgb_u8[j].astype(np.float32)
        img = img * (1.0 - a[..., None]) + col * a[..., None]
    return np.clip(np.round(img), 0, 255).astype(np.uint8)


def load_rgb_input(path: Path, paper_rgb_u8: np.ndarray) -> np.ndarray:
    with Image.open(path) as im:
        im = ImageOps.exif_transpose(im)
        has_alpha = im.mode in ("RGBA", "LA", "PA") or (im.mode == "P" and "transparency" in im.info)
        if has_alpha:
            rgba = im.convert("RGBA")
            bg = Image.new("RGBA", rgba.size, tuple(int(v) for v in paper_rgb_u8) + (255,))
            bg.alpha_composite(rgba)
            rgb = bg.convert("RGB")
        else:
            rgb = im.convert("RGB")
        return np.asarray(rgb, dtype=np.uint8).copy()


# ----------------------------- 主流程 -----------------------------
def separate_image_legacy(
    img_u8: np.ndarray,
    inks: int,
    paper_u8: np.ndarray,
    seed: int = 0,
    min_area: int | None = None,
) -> dict:
    """通用 KMeans 自动分色（--inks != 5 时使用，保留旧的自由分色能力）。"""
    h, w, _ = img_u8.shape
    img_rgb = img_u8.astype(np.float32) / 255.0
    lab = rgb_to_lab(img_rgb)
    paper_rgb = paper_u8.astype(np.float32) / 255.0
    paper_lab = rgb_to_lab(paper_rgb)

    k_clusters = inks + 1
    samples = sample_lab_pixels(lab, seed)
    if len(samples) < k_clusters:
        raise ValueError(f"图像像素太少（{len(samples)} 个采样点），无法分成 {k_clusters} 类")
    km = KMeans(n_clusters=k_clusters, n_init=KMEANS_N_INIT, random_state=seed)
    km.fit(samples)
    centers = km.cluster_centers_.astype(np.float32)
    paper_label = pick_paper_cluster(centers, paper_lab)

    flat_lab = lab.reshape(-1, 3)
    unary = ((flat_lab[:, None, :] - centers[None, :, :]) ** 2).sum(axis=-1).reshape(h, w, k_clusters)
    labels = unary.argmin(axis=-1).astype(np.int32)

    if min_area is None:
        paper_area = 0  # 纸色留白不清理：纸屑只是露出纸底，不脏印版，还能保住最细的小字笔画
        ink_area = int(np.clip(round(h * w / INK_MIN_AREA_DIVISOR), *INK_MIN_AREA_BOUNDS))
        thresholds = [ink_area] * k_clusters
        thresholds[paper_label] = paper_area
        min_area_meta = {"paper": paper_area, "ink": ink_area}
    else:
        min_area = int(min_area)
        thresholds = [max(0, min_area)] * k_clusters
        min_area_meta = {"paper": max(0, min_area), "ink": max(0, min_area)}
    if max(thresholds) > 1:
        labels = clean_small_components(labels, unary.astype(np.float32), thresholds)

    # 只保留有像素的油墨簇，并按审美校正后的明度从亮到暗排序（亮墨在底层，暗墨在上层）
    entries = []
    for ci in range(k_clusters):
        if ci == paper_label:
            continue
        count = int((labels == ci).sum())
        if count == 0:
            continue
        adj_lab = adjust_ink_lab(centers[ci])
        rgb_f = lab_to_rgb(adj_lab)
        rgb_u8 = np.clip(np.round(rgb_f * 255.0), 0, 255).astype(np.uint8)
        base_name = default_ink_name(adj_lab)
        entries.append(
            {
                "cluster": ci,
                "lab": adj_lab,
                "rgb_u8": rgb_u8,
                "name": base_name,
                "sort_L": float(adj_lab[0]),
            }
        )
    entries.sort(key=lambda e: (-e["sort_L"], e["cluster"]))
    names = make_unique_names([e["name"] for e in entries])
    n_ink = len(entries)
    ink_rgb_u8 = np.zeros((n_ink, 3), dtype=np.uint8)
    ink_colors = np.zeros((n_ink, 3), dtype=np.float32)
    label_to_ink = np.full(k_clusters, -1, dtype=np.int32)
    for out_idx, (e, nm) in enumerate(zip(entries, names)):
        e["index"] = out_idx
        e["name"] = nm
        ink_rgb_u8[out_idx] = e["rgb_u8"]
        ink_colors[out_idx] = e["rgb_u8"].astype(np.float32) / 255.0
        label_to_ink[e["cluster"]] = out_idx

    alphas = soft_edge_alphas(labels, ink_colors, label_to_ink, paper_label, paper_rgb, img_rgb)
    preview_u8 = composite_over_paper(alphas, ink_rgb_u8, paper_u8)

    # 还原误差（preview vs 原图）
    prev_rgb_f = preview_u8.astype(np.float32) / 255.0
    prev_lab = rgb_to_lab(prev_rgb_f)
    de2000 = delta_e_ciede2000(lab, prev_lab)
    de76 = delta_e_76(lab, prev_lab)
    rmse = float(np.sqrt(((preview_u8.astype(np.float64) - img_u8.astype(np.float64)) ** 2).mean()))
    psnr = float(20.0 * math.log10(255.0 / rmse)) if rmse > 1e-9 else float("inf")
    fidelity = {
        "delta_e_2000_mean": round(float(de2000.mean()), 2),
        "delta_e_2000_p95": round(float(np.percentile(de2000, 95)), 2),
        "delta_e_76_mean": round(float(de76.mean()), 2),
        "rmse_rgb": round(rmse, 2),
        "psnr_db": round(psnr, 2),
    }

    ink_stats = []
    total = h * w
    for e in entries:
        i = e["index"]
        a = alphas[i]
        covered = a >= COVERAGE_THRESHOLD
        pixels = int(covered.sum())
        ink_stats.append(
            {
                "index": i,
                "name": e["name"],
                "hex": rgb_to_hex(e["rgb_u8"]),
                "coverage": round(pixels / total, 4),
                "pixels": pixels,
                "_rgb_u8": e["rgb_u8"],
            }
        )

    # 投影参数按分辨率放大
    scale = max(1.0, max(h, w) / 1024.0)
    shadow_style = {
        "blur_px": round(SHADOW_BLUR_BASE * scale, 2),
        "offset": [int(round(SHADOW_OFFSET_BASE[0] * scale)), int(round(SHADOW_OFFSET_BASE[1] * scale))],
        "opacity": SHADOW_OPACITY,
        "padding": 0,
        "note": "shadow-<i>.png 与 ink-<i>.png 同尺寸不留边；向下向右偏移，边缘投影会被画布裁掉。",
    }

    return {
        "width": w,
        "height": h,
        "paper_rgb_u8": paper_u8,
        "alphas": alphas,
        "ink_rgb_u8": ink_rgb_u8,
        "preview_u8": preview_u8,
        "ink_stats": ink_stats,
        "fidelity": fidelity,
        "shadow_style": shadow_style,
        "min_area": min_area_meta,
        "separation": "kmeans-auto",
        "paper_tolerance": None,
    }


def _assemble_result(
    img_u8: np.ndarray,
    lab: np.ndarray,
    paper_u8: np.ndarray,
    labels: np.ndarray,
    unary: np.ndarray,
    paper_label: int,
    entries: list[dict],
    thresholds: list[int],
    min_area_meta: dict,
    separation: str,
) -> dict:
    """清理小连通域 → 软边 alpha → 合成预览 → 还原误差与每版统计（语义五类路径共用）。"""
    h, w, _ = img_u8.shape
    img_rgb = img_u8.astype(np.float32) / 255.0
    paper_rgb = paper_u8.astype(np.float32) / 255.0
    if max(thresholds) > 1:
        labels = clean_small_components(labels, unary.astype(np.float32), thresholds)

    n_ink = len(entries)
    ink_rgb_u8 = np.zeros((n_ink, 3), dtype=np.uint8)
    ink_colors = np.zeros((n_ink, 3), dtype=np.float32)
    label_to_ink = np.full(unary.shape[-1], -1, dtype=np.int32)
    for out_idx, e in enumerate(entries):
        e["index"] = out_idx
        ink_rgb_u8[out_idx] = e["rgb_u8"]
        ink_colors[out_idx] = e["rgb_u8"].astype(np.float32) / 255.0
        label_to_ink[int(e["cluster"])] = out_idx

    alphas = soft_edge_alphas(labels, ink_colors, label_to_ink, paper_label, paper_rgb, img_rgb)
    preview_u8 = composite_over_paper(alphas, ink_rgb_u8, paper_u8)

    prev_lab = rgb_to_lab(preview_u8.astype(np.float32) / 255.0)
    de2000 = delta_e_ciede2000(lab, prev_lab)
    de76 = delta_e_76(lab, prev_lab)
    rmse = float(np.sqrt(((preview_u8.astype(np.float64) - img_u8.astype(np.float64)) ** 2).mean()))
    psnr = float(20.0 * math.log10(255.0 / rmse)) if rmse > 1e-9 else float("inf")
    fidelity = {
        "delta_e_2000_mean": round(float(de2000.mean()), 2),
        "delta_e_2000_p95": round(float(np.percentile(de2000, 95)), 2),
        "delta_e_76_mean": round(float(de76.mean()), 2),
        "rmse_rgb": round(rmse, 2),
        "psnr_db": round(psnr, 2),
    }

    total = h * w
    ink_stats = []
    for e in entries:
        i = e["index"]
        a = alphas[i]
        pixels = int((a >= COVERAGE_THRESHOLD).sum())
        stat = {
            "index": i,
            "name": e["name"],
            "hex": rgb_to_hex(e["rgb_u8"]),
            "coverage": round(pixels / total, 4),
            "pixels": pixels,
            "_rgb_u8": e["rgb_u8"],
        }
        if e.get("kind"):
            stat["kind"] = e["kind"]
        ink_stats.append(stat)

    scale = max(1.0, max(h, w) / 1024.0)
    shadow_style = {
        "blur_px": round(SHADOW_BLUR_BASE * scale, 2),
        "offset": [int(round(SHADOW_OFFSET_BASE[0] * scale)), int(round(SHADOW_OFFSET_BASE[1] * scale))],
        "opacity": SHADOW_OPACITY,
        "padding": 0,
        "note": "shadow-<i>.png 与 ink-<i>.png 同尺寸不留边；向下向右偏移，边缘投影会被画布裁掉。",
    }
    return {
        "width": w,
        "height": h,
        "paper_rgb_u8": paper_u8,
        "alphas": alphas,
        "ink_rgb_u8": ink_rgb_u8,
        "preview_u8": preview_u8,
        "ink_stats": ink_stats,
        "fidelity": fidelity,
        "shadow_style": shadow_style,
        "min_area": min_area_meta,
        "separation": separation,
        "paper_tolerance": None,
    }


def separate_image(
    img_u8: np.ndarray,
    inks: int,
    paper_u8: np.ndarray,
    seed: int = 0,
    min_area: int | None = None,
) -> dict:
    """默认 5 版走固定五类语义分色；其他 --inks 走通用 KMeans 自动分色。"""
    if int(inks) == len(CANONICAL_INKS):
        return separate_image_semantic5(img_u8, paper_u8, seed=seed, min_area=min_area)
    return separate_image_legacy(img_u8, inks, paper_u8, seed=seed, min_area=min_area)


def safe_slug(value: str) -> str:
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._-]*", value):
        raise ValueError("slug 只能含字母、数字、点、下划线和连字符，且以字母或数字开头")
    return value


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(
        description="把复古套色插画拆成纸色 + 多块油墨印版（RGBA PNG）及投影贴图。",
        formatter_class=argparse.RawDescriptionHelpFormatter,
    )
    p.add_argument("--input", required=True, help="输入插画路径（只读）")
    p.add_argument("--slug", required=True, help="印版组 slug（写入 meta.json，如 sample-01）")
    p.add_argument("--out", default=None, help="输出目录；省略则 <项目>/assets/layers/<slug>")
    p.add_argument(
        "--inks",
        type=int,
        default=DEFAULT_INKS,
        help=f"油墨印版数（范围 1-8）。默认 {DEFAULT_INKS}=固定五类语义印版：奶油黄/雾蓝/鼠尾草/朱砂/靛墨；其他值走通用 KMeans 自动分色",
    )
    p.add_argument("--paper", default=DEFAULT_PAPER, help=f"纸色 #RRGGBB（默认 {DEFAULT_PAPER}）")
    p.add_argument(
        "--min-area",
        type=int,
        default=None,
        help="手动指定所有标签统一的小连通域清理阈值（像素）；0 关闭；默认自动只清油墨：≈H*W/16000（12-160），纸色不清理",
    )
    p.add_argument("--seed", type=int, default=0, help="KMeans 随机种子（默认 0，结果可复现）")
    return p


def main(argv=None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    try:
        slug = safe_slug(args.slug)
        paper_u8 = parse_hex_color(args.paper).astype(np.uint8)
        if not (1 <= args.inks <= 8):
            raise ValueError("--inks 须在 1-8 之间")
        if args.min_area is not None and args.min_area < 0:
            raise ValueError("--min-area 不能为负")
        in_path = Path(args.input)
        if not in_path.is_file():
            raise ValueError(f"找不到输入文件：{in_path}")
    except ValueError as e:
        parser.error(str(e))

    project_root = Path(__file__).resolve().parent.parent
    out_dir = Path(args.out) if args.out else project_root / "assets" / "layers" / slug
    out_dir.mkdir(parents=True, exist_ok=True)
    # 清掉上一次运行留下的旧印版/投影，避免 ink 数量变化时残留旧文件（不动其他文件）
    for old in list(out_dir.glob("ink-*.png")) + list(out_dir.glob("shadow-*.png")):
        try:
            old.unlink()
        except OSError:
            pass

    img_u8 = load_rgb_input(in_path, paper_u8)
    result = separate_image(img_u8, args.inks, paper_u8, seed=args.seed, min_area=args.min_area)
    h, w = result["height"], result["width"]
    alphas = result["alphas"]
    ink_rgb_u8 = result["ink_rgb_u8"]
    shadow_style = result["shadow_style"]
    dx, dy = shadow_style["offset"]
    blur_px = shadow_style["blur_px"]

    inks_meta = []
    for stat in result["ink_stats"]:
        i = stat["index"]
        ink_file = f"ink-{i}.png"
        shadow_file = f"shadow-{i}.png"
        rgba = np.zeros((h, w, 4), dtype=np.uint8)
        rgba[..., :3] = stat["_rgb_u8"]
        rgba[..., 3] = alphas[i]
        Image.fromarray(rgba, mode="RGBA").save(out_dir / ink_file, format="PNG")
        shadow_rgba = make_shadow_rgba(alphas[i], blur_px, dx, dy, SHADOW_OPACITY)
        Image.fromarray(shadow_rgba, mode="RGBA").save(out_dir / shadow_file, format="PNG")
        entry = {"index": i, "name": stat["name"]}
        if stat.get("kind"):
            entry["kind"] = stat["kind"]
        entry.update(
            {
                "hex": stat["hex"],
                "rgb": [int(v) for v in stat["_rgb_u8"]],
                "coverage": stat["coverage"],
                "pixels": stat["pixels"],
                "file": ink_file,
                "shadow": shadow_file,
            }
        )
        inks_meta.append(entry)

    Image.fromarray(result["preview_u8"], mode="RGB").save(
        out_dir / "preview.jpg", format="JPEG", quality=93, subsampling=0, optimize=True
    )

    meta = {
        "slug": slug,
        "width": w,
        "height": h,
        "paper": rgb_to_hex(paper_u8),
        "inks_requested": args.inks,
        "inks_count": len(inks_meta),
        "inks": inks_meta,
        "separation": result.get("separation", "kmeans-auto"),
        "stack_order": (
            "ink-0 最底，index 越大越在上；按 index 升序叠在纸色上。"
            + (
                "五类固定顺序：奶油黄(cream)→鼠尾草(sage)→雾蓝(haze)→朱砂(vermilion)→靛墨(ink)。"
                if result.get("separation") == "semantic-5"
                else ""
            )
        ),
        "coverage_threshold": COVERAGE_THRESHOLD,
        "coverage_note": "coverage = alpha>=128 的像素数 / 总像素数；软边有序叠印会使下层在边界处保持不透明，故各版覆盖率之和可大于 1；alpha 全为 0 的像素露出纸底",
        "min_area": result["min_area"],
        "min_area_note": "默认自动只清油墨标签（阈值≈H*W/16000，12-160px）；纸色留白不清理以保护小字和纸面纹理；手动 --min-area 时所有标签统一阈值",
        "source": in_path.name,
        "fidelity": result["fidelity"],
        "shadow_style": shadow_style,
        "generator": "tools/separate.py",
    }
    if result.get("separation") == "semantic-5":
        meta["canonical_inks"] = [{"kind": k, "name": n} for k, n in CANONICAL_INKS]
        meta["paper_tolerance"] = result.get("paper_tolerance", PAPER_TOL)
        meta["paper_tolerance_note"] = "像素与纸色 Lab ΔE76 <= paper_tolerance 且比任何油墨中心更近，才归为纸色留白（不印油墨）"
    (out_dir / "meta.json").write_text(json.dumps(meta, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    summary = {
        "slug": slug,
        "width": w,
        "height": h,
        "paper": meta["paper"],
        "inks": [
            {
                "index": it["index"],
                "name": it["name"],
                **({"kind": it["kind"]} if "kind" in it else {}),
                "hex": it["hex"],
                "coverage": it["coverage"],
                "pixels": it["pixels"],
            }
            for it in inks_meta
        ],
        "separation": result.get("separation", "kmeans-auto"),
        "fidelity": result["fidelity"],
        "out_dir": str(out_dir.resolve()),
    }
    print(json.dumps(summary, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    if hasattr(sys.stdout, "reconfigure"):
        try:
            sys.stdout.reconfigure(encoding="utf-8")
        except Exception:
            pass
    raise SystemExit(main())
