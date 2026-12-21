#!/usr/bin/env python3
"""把 separate.py 输出的全尺寸印版压缩成网页用尺寸（默认墨版 960×1280、投影 288×384、预览 900×1200）。

用法：
    python tools/optimize_layers.py            # 处理 assets/layers/plate-1..6
    python tools/optimize_layers.py --ink-width 960 --shadow-width 288

说明：separate.py 直接输出原始分辨率（1752×2336 的 RGBA 贴图每张约 16 MB 显存）；
网页实测最大显示约 560 CSS px，960×1280 在 2× 屏上已足够清晰。重跑 separate.py 后再跑一次本脚本即可。
"""
import argparse
from pathlib import Path
from PIL import Image

HERE = Path(__file__).resolve().parent.parent
LAYERS = HERE / "assets" / "layers"


def resize_save(path: Path, width: int, height: int | None = None, fmt: str | None = None):
    im = Image.open(path)
    w, h = im.size
    if height is None:
        height = round(h * width / w)
    if (w, h) == (width, height):
        return 0
    out = im.resize((width, height), Image.LANCZOS)
    if fmt == "JPEG":
        if out.mode == "RGBA":
            bg = Image.new("RGB", out.size, (242, 238, 228))
            bg.paste(out, mask=out.split()[3])
            out = bg
        elif out.mode != "RGB":
            out = out.convert("RGB")
        out.save(path, "JPEG", quality=88, optimize=True)
    else:
        out.save(path, "PNG", optimize=True)
    return 1


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--ink-width", type=int, default=960)
    ap.add_argument("--shadow-width", type=int, default=288)
    ap.add_argument("--preview-width", type=int, default=900)
    ap.add_argument("--slugs", nargs="*", default=[f"plate-{i}" for i in range(1, 7)])
    args = ap.parse_args()

    for slug in args.slugs:
        d = LAYERS / slug
        if not d.exists():
            print(f"skip {slug}: 不存在")
            continue
        n = 0
        for p in sorted(d.glob("ink-*.png")):
            n += resize_save(p, args.ink_width)
        for p in sorted(d.glob("shadow-*.png")):
            n += resize_save(p, args.shadow_width)
        pv = d / "preview.jpg"
        if pv.exists():
            n += resize_save(pv, args.preview_width, fmt="JPEG")
        print(f"{slug}: 压缩 {n} 个文件")


if __name__ == "__main__":
    main()
