#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
套色 · 自托管字体构建脚本

产出（全部落在 套色/ 目录内）：
  套色/assets/fonts.css          带 unicode-range 的 @font-face 规则（url 为相对路径 fonts/xxx.woff2）
  套色/assets/fonts/*.woff2      字体文件

字体家族 / 字重：
  'Noto Serif SC'  400 / 700（中文主字体，按字符块切分）
  'EB Garamond'    400 normal / 400 italic / 500 normal（拉丁衬线）
  'Azeret Mono'    400 / 500（标注等宽）

做法：
  - 中文：Noto Serif SC 变量字体（google/fonts 官方仓库）实例化出 400/700，
    再用 fontTools 按 420 字一块本地切 woff2（不依赖在线 text= 子集接口，
    因为 Google Fonts 的 text= 目前对中文字符只返回 '?'）。
  - 拉丁：直接走 Google Fonts CSS API（Chrome UA）取 latin + latin-ext 两片 woff2。
  - 字符集：GB2312 全部汉字（一级 3755 + 二级 3008）+ 常用标点符号 +
    扫描 套色 项目目录（及参考目录 个人小站 的文本）里出现过的所有字符。
  - 字体源文件缓存在系统临时目录（可用环境变量 TAOSE_FONT_CACHE 指定），不污染项目。

用法：
  python tools/build_fonts.py            # 构建 + 校验
  python tools/build_fonts.py --verify   # 只校验现有产出
  python tools/build_fonts.py --no-level2  # 只收 GB2312 一级汉字（不推荐）
"""
import io
import os
import re
import sys
import time
import shutil
import tempfile
import urllib.parse
import urllib.request
from concurrent.futures import ProcessPoolExecutor

HERE = os.path.dirname(os.path.abspath(__file__))          # 套色/tools
PROJ = os.path.dirname(HERE)                                # 套色
ASSETS = os.path.join(PROJ, 'assets')
OUT = os.path.join(ASSETS, 'fonts')
OUT_CSS = os.path.join(ASSETS, 'fonts.css')
REF_DIR = os.path.join(os.path.dirname(PROJ), '个人小站')   # 只读扫描参考文本
CACHE = os.environ.get('TAOSE_FONT_CACHE') or os.path.join(
    tempfile.gettempdir(), 'taose_fonts_cache')

UA = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 '
                    '(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'}

CHUNK = 420

# google/fonts 官方仓库里的 Noto Serif SC 变量字体（与 Google Fonts CSS 同源）
NOTO_VF_URL = ('https://raw.githubusercontent.com/google/fonts/main/'
               'ofl/notoserifsc/NotoSerifSC%5Bwght%5D.ttf')
NOTO_WEIGHTS = [400, 700]

# (family, axis query, weight, style, 文件名前缀)
LATIN_FACES = [
    ('EB Garamond', 'wght@400', 400, 'normal', 'EBGaramond-400'),
    ('EB Garamond', 'ital,wght@1,400', 400, 'italic', 'EBGaramond-400-italic'),
    ('EB Garamond', 'wght@500', 500, 'normal', 'EBGaramond-500'),
    ('Azeret Mono', 'wght@400', 400, 'normal', 'AzeretMono-400'),
    ('Azeret Mono', 'wght@500', 500, 'normal', 'AzeretMono-500'),
]

PUNCT = (
    '　、。，．；：？！“”‘’（）《》〈〉【】〔〕〖〗「」『』'
    '—–‐‑…·•‧×÷±°℃％‰→←↑↓↔↕※§¶†‡№©®™'
    '０１２３４５６７８９'
    'ＡＢＣＤＥＦＧＨＩＪＫＬＭＮＯＰＱＲＳＴＵＶＷＸＹＺ'
    'ａｂｃｄｅｆｇｈｉｊｋｌｍｎｏｐｑｒｓｔｕｖｗｘｙｚ'
    '零一二三四五六七八九十百千万亿壹贰叁肆伍陆柒捌玖拾年月日时分秒周星期'
    '第页卷章节条项组批件号版份'
    '￥＄€£¥★☆○●◎◇◆□■△▲▽▼'
)

TEXT_EXTS = ('.md', '.txt', '.py', '.html', '.htm', '.css', '.js', '.mjs',
             '.json', '.yml', '.yaml', '.csv', '.svg', '.ts', '.ps1')
SKIP_DIRS = {'.git', 'node_modules', 'fonts', 'thumbs', 'vendor',
             '__pycache__', '.cache', '.obsidian', '.vscode'}
MAX_SCAN_BYTES = 1_500_000


# ---------------------------------------------------------------- 字符集
def gb2312_hanzi(include_level2=True):
    """GB2312 汉字：一级（16~55 区，3755 字）+ 二级（56~87 区，3008 字）。"""
    chars = []
    qu_end = 88 if include_level2 else 56
    for qu in range(16, qu_end):
        for wei in range(1, 95):
            try:
                ch = bytes([0xA0 + qu, 0xA0 + wei]).decode('gb2312')
            except UnicodeDecodeError:
                continue
            chars.append(ch)
    return chars


def scan_text_dir(root, chars):
    if not os.path.isdir(root):
        return 0
    n = 0
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = [d for d in dirnames if d not in SKIP_DIRS]
        for fn in filenames:
            if not fn.lower().endswith(TEXT_EXTS):
                continue
            p = os.path.join(dirpath, fn)
            try:
                if os.path.getsize(p) > MAX_SCAN_BYTES:
                    continue
                with open(p, encoding='utf-8', errors='ignore') as f:
                    chars.update(f.read())
                n += 1
            except OSError:
                pass
    return n


def collect_cjk_chars(include_level2=True):
    raw = set()
    raw.update(gb2312_hanzi(include_level2))
    raw.update(PUNCT)
    scan_text_dir(PROJ, raw)
    scan_text_dir(REF_DIR, raw)
    # 只保留 CJK 字体该管的字符：>= U+2000，排除私用区 / 代理区 / 替换符
    cjk = set()
    for c in raw:
        cp = ord(c)
        if cp < 0x2000:
            continue
        if 0xE000 <= cp <= 0xF8FF or 0xD800 <= cp <= 0xDFFF or cp == 0xFFFD:
            continue
        cjk.add(c)
    return cjk


def range_str(cps):
    """把码点集合压成 CSS unicode-range 字符串。"""
    cps = sorted(set(cps))
    parts = []
    start = prev = None
    for cp in cps:
        if start is None:
            start = prev = cp
        elif cp == prev + 1:
            prev = cp
        else:
            parts.append(f'U+{start:04X}' if start == prev else f'U+{start:04X}-{prev:04X}')
            start = prev = cp
    if start is not None:
        parts.append(f'U+{start:04X}' if start == prev else f'U+{start:04X}-{prev:04X}')
    return ', '.join(parts)


# ---------------------------------------------------------------- 网络 / 缓存
def fetch_bytes(url, timeout=120, retries=3):
    last = None
    for i in range(retries):
        try:
            req = urllib.request.Request(url, headers=UA)
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.read()
        except Exception as e:  # noqa
            last = e
            time.sleep(2 + i * 2)
    raise RuntimeError(f'下载失败 {url}: {last}')


def fetch_text(url, timeout=60, retries=3):
    return fetch_bytes(url, timeout=timeout, retries=retries).decode('utf-8')


def ensure_noto_sources():
    os.makedirs(CACHE, exist_ok=True)
    vf = os.path.join(CACHE, 'NotoSerifSC-VF.ttf')
    if not (os.path.exists(vf) and os.path.getsize(vf) > 10_000_000):
        print(f'下载 Noto Serif SC 变量字体（约 25MB）-> {vf}')
        data = fetch_bytes(NOTO_VF_URL, timeout=180)
        with open(vf, 'wb') as f:
            f.write(data)
    return vf


def instance_weight(vf_path, weight):
    """把变量字体实例化成静态字重，缓存在 CACHE。"""
    from fontTools.ttLib import TTFont
    from fontTools.varLib.instancer import instantiateVariableFont
    out = os.path.join(CACHE, f'NotoSerifSC-{weight}.ttf')
    if os.path.exists(out) and os.path.getsize(out) > 5_000_000:
        return out
    t0 = time.time()
    print(f'实例化 Noto Serif SC wght={weight} ...')
    font = TTFont(vf_path)
    instantiateVariableFont(font, {'wght': weight}, inplace=True, updateFontNames=True)
    font.save(out)
    print(f'  完成 {os.path.getsize(out)//1024}KB，用时 {time.time()-t0:.1f}s')
    return out


# ---------------------------------------------------------------- 中文切块
def _subset_job(args):
    src, chars, out_path = args
    from fontTools import subset
    opts = subset.Options()
    opts.flavor = 'woff2'
    opts.layout_features = ['*']   # 保留 vert/vrt2 等，竖排也正常
    opts.name_IDs = ['*']
    opts.notdef_outline = True
    font = subset.load_font(src, opts)
    ss = subset.Subsetter(opts)
    ss.populate(unicodes=[ord(c) for c in chars])
    ss.subset(font)
    subset.save_font(font, out_path, opts)
    return out_path, os.path.getsize(out_path)


def build_cjk(include_level2=True):
    from fontTools.ttLib import TTFont
    vf = ensure_noto_sources()
    chars = collect_cjk_chars(include_level2)
    # 先实例化 400 看 cmap，用字体真实覆盖过滤字符（避免 unicode-range 虚报）
    static = {w: instance_weight(vf, w) for w in NOTO_WEIGHTS}
    cmap0 = TTFont(static[NOTO_WEIGHTS[0]], lazy=True).getBestCmap()
    missing = sorted(c for c in chars if ord(c) not in cmap0)
    chars = sorted((c for c in chars if ord(c) in cmap0), key=ord)
    print(f'中文字符集: {len(chars)} 个（源集合去掉字体缺失 {len(missing)} 个: '
          f'{"".join(missing)[:60]}）')
    chunks = [chars[i:i + CHUNK] for i in range(0, len(chars), CHUNK)]
    print(f'按每块 {CHUNK} 字切分 -> {len(chunks)} 块/字重，共 {len(chunks)*len(NOTO_WEIGHTS)} 个文件')

    rules = []
    for weight in NOTO_WEIGHTS:
        tag = f'NotoSerifSC-{weight}'
        jobs = []
        for i, ch in enumerate(chunks):
            path = os.path.join(OUT, f'{tag}-{i:03d}.woff2')
            jobs.append((static[weight], ch, path))
        t0 = time.time()
        with ProcessPoolExecutor(max_workers=3) as ex:
            for path, size in ex.map(_subset_job, jobs):
                print(f'  {os.path.basename(path)}  {size//1024}KB')
        print(f'  {tag} 切块完成，用时 {time.time()-t0:.1f}s')
        for i, ch in enumerate(chunks):
            rules.append(('Noto Serif SC', 'normal', weight,
                          f'{tag}-{i:03d}.woff2', range_str(ord(c) for c in ch)))
    return rules


# ---------------------------------------------------------------- 拉丁字体
def build_latin():
    rules = []
    for family, axis, weight, style, tag in LATIN_FACES:
        url = (f'https://fonts.googleapis.com/css2?family='
               f'{urllib.parse.quote(family)}:{axis}&display=swap')
        css = fetch_text(url)
        kept = []
        for b in css.split('@font-face')[1:]:
            st = re.search(r'font-style:\s*([^;]+);', b)
            wt = re.search(r'font-weight:\s*([^;]+);', b)
            mu = re.search(r'url\((https://[^)]+)\)', b)
            ur = re.search(r'unicode-range:\s*([^;]+);', b)
            if not (mu and ur):
                continue
            ur_s = ur.group(1).strip()
            # 只留 latin（含 U+0000-00FF）与 latin-ext（从 U+0100 起）两片
            if 'U+0000-00FF' in ur_s:
                kind = 'latin'
            elif 'U+0100-' in ur_s:
                kind = 'ext'
            else:
                continue
            kept.append((kind, mu.group(1), ur_s,
                         st.group(1).strip() if st else style,
                         wt.group(1).strip() if wt else str(weight)))
        got = {k[0] for k in kept}
        if 'latin' not in got:
            raise RuntimeError(f'{family} {axis} 没取到 latin 子集:\n{css[:400]}')
        from fontTools.ttLib import TTFont
        for kind, font_url, ur_s, st, wt in kept:
            fn = f'{tag}.woff2' if kind == 'latin' else f'{tag}-ext.woff2'
            data = fetch_bytes(font_url)
            if data[:4] != b'wOF2':
                raise RuntimeError(f'{fn} 不是 woff2（前 4 字节 {data[:4]!r}）')
            with open(os.path.join(OUT, fn), 'wb') as f:
                f.write(data)
            # Google 声明的 unicode-range 比子集实际 cmap 宽（含控制符/字体里没有的扩展拉丁），
            # 这里收紧到「声明范围 ∩ 实际 cmap」，缺的字交给下一层字体回退。
            cmap = set(TTFont(io.BytesIO(data)).getBestCmap())
            declared = parse_range(ur_s)
            actual = declared & cmap
            if not actual:
                raise RuntimeError(f'{fn} cmap 与声明范围无交集')
            ur_actual = range_str(actual)
            print(f'  {fn}  {len(data)//1024}KB  ({family} {st} {wt} {kind}) '
                  f'声明 {len(declared)} 码点 -> 实际 {len(actual)}')
            # 斜体以 CSS API 返回的 font-style 为准（EB Garamond italic 是独立文件）
            rules.append((family, st, wt, fn, ur_actual))
    return rules


# ---------------------------------------------------------------- 输出 CSS
def write_css(rules):
    lines = ['/* 自动生成：tools/build_fonts.py — 套色 自托管字体（Google Fonts 源），离线可用 */', '']
    for family, style, weight, fn, ur in rules:
        lines += [
            '@font-face {',
            f"  font-family: '{family}';",
            f'  font-style: {style};',
            f'  font-weight: {weight};',
            '  font-display: swap;',
            f"  src: url('fonts/{fn}') format('woff2');",
            f'  unicode-range: {ur};',
            '}',
            '',
        ]
    with open(OUT_CSS, 'w', encoding='utf-8', newline='\n') as f:
        f.write('\n'.join(lines))


# ---------------------------------------------------------------- 校验
def parse_range(ur):
    cps = set()
    for part in ur.split(','):
        part = part.strip().upper()
        if not part.startswith('U+'):
            continue
        body = part[2:]
        if '-' in body:
            a, b = body.split('-')
            cps.update(range(int(a, 16), int(b, 16) + 1))
        elif '?' in body:
            lo = int(body.replace('?', '0'), 16)
            hi = int(body.replace('?', 'F'), 16)
            cps.update(range(lo, hi + 1))
        else:
            cps.add(int(body, 16))
    return cps


def verify():
    from fontTools.ttLib import TTFont
    css = open(OUT_CSS, encoding='utf-8').read()
    blocks = re.findall(r'@font-face\s*\{(.*?)\}', css, re.S)
    print(f'fonts.css: {len(blocks)} 条 @font-face 规则，{os.path.getsize(OUT_CSS)//1024}KB')
    ok = True
    faces = {}
    referenced = set()
    total_cps = 0
    for b in blocks:
        fam = re.search(r"font-family:\s*'([^']+)'", b).group(1)
        style = re.search(r'font-style:\s*([^;]+);', b).group(1).strip()
        weight = re.search(r'font-weight:\s*([^;]+);', b).group(1).strip()
        fn = re.search(r"url\('fonts/([^']+)'\)", b).group(1)
        ur = re.search(r'unicode-range:\s*([^;]+);', b).group(1).strip()
        referenced.add(fn)
        p = os.path.join(OUT, fn)
        if not os.path.exists(p):
            print(f'  [缺失] {fn}')
            ok = False
            continue
        with open(p, 'rb') as f:
            if f.read(4) != b'wOF2':
                print(f'  [非woff2] {fn}')
                ok = False
        try:
            cmap = TTFont(p, lazy=True).getBestCmap()
        except Exception as e:
            print(f'  [无法读取] {fn}: {e}')
            ok = False
            continue
        want = parse_range(ur)
        miss = want - set(cmap)
        total_cps += len(want)
        if miss:
            ok = False
            print(f'  [cmap缺字] {fn} 缺 {len(miss)} 个: '
                  f'{"".join(chr(c) for c in sorted(miss))[:40]}')
        key = (fam, style, weight)
        faces.setdefault(key, {'files': [], 'cps': set(), 'cmaps': []})
        faces[key]['files'].append(fn)
        faces[key]['cps'] |= want
        faces[key]['cmaps'].append(set(cmap))
    files_on_disk = sorted(f for f in os.listdir(OUT) if f.endswith('.woff2'))
    extra = set(files_on_disk) - referenced
    if extra:
        print(f'  [多余未引用文件] {sorted(extra)}')
        ok = False

    print('\n各字体家族/字重：')
    for key in sorted(faces):
        fam, style, weight = key
        info = faces[key]
        union = set().union(*info['cmaps'])
        n_hanzi = sum(1 for cp in union if 0x4E00 <= cp <= 0x9FFF)
        print(f'  {fam:<14} {style:<6} {weight:<4} 规则 {len(info["files"]):>2} 条  '
              f'声明码点 {len(info["cps"]):>4}  cmap 汉字 {n_hanzi:>4}')

    # 抽样：测试串在 Noto Serif SC 400/700 的每个字都必须落在某块的 cmap 里
    sample = '套色拆版错位朱砂鼠尾草渡轮电车邮局'
    print('\n抽样汉字（Noto Serif SC）：')
    gb1 = set(gb2312_hanzi(False))
    gb_all = set(gb2312_hanzi(True))
    for w in ('400', '700'):
        union = set().union(*faces[('Noto Serif SC', 'normal', w)]['cmaps'])
        miss = [c for c in sample if ord(c) not in union]
        miss_gb1 = gb1 - {chr(cp) for cp in union}
        miss_gb = gb_all - {chr(cp) for cp in union}
        hit = {}
        for c in sample:
            cp = ord(c)
            for fn, cm in zip(faces[('Noto Serif SC', 'normal', w)]['files'],
                              faces[('Noto Serif SC', 'normal', w)]['cmaps']):
                if cp in cm:
                    hit.setdefault(fn, []).append(c)
                    break
        print(f'  {w}: 抽样缺 {len(miss) if miss else 0} 个；GB2312 一级缺 {len(miss_gb1)}；'
              f'GB2312 一二级(6763) 缺 {len(miss_gb)}')
        print(f'      分布 {hit}')
        if miss or miss_gb1 or miss_gb:
            ok = False
    print('\n拉丁/ASCII 抽样：')
    for key in sorted(faces):
        if key[0] == 'Noto Serif SC':
            continue
        union = set().union(*faces[key]['cmaps'])
        miss = [c for c in ('ABCxyz0123456789 .,;:!?@#&%()[]{}—–“”‘’…') if ord(c) not in union]
        print(f'  {key}: ASCII/标点缺 {miss if miss else 0}')
        if miss:
            ok = False

    total = sum(os.path.getsize(os.path.join(OUT, f)) for f in files_on_disk)
    print(f'\n文件: {len(files_on_disk)} 个 woff2，合计 {total} 字节（{total/1024:.1f} KB / {total/1024/1024:.2f} MB）')
    print('校验结果:', '通过 ✓' if ok else '失败 ✗')
    return ok


def main():
    args = sys.argv[1:]
    os.makedirs(OUT, exist_ok=True)
    if '--verify' not in args:
        include_level2 = '--no-level2' not in args
        # 清掉旧的 woff2，避免残留
        for fn in os.listdir(OUT):
            if fn.endswith('.woff2'):
                os.remove(os.path.join(OUT, fn))
        print('== 拉丁字体（Google Fonts CSS API）==')
        latin_rules = build_latin()
        print('\n== 中文字体（Noto Serif SC，本地切块）==')
        cjk_rules = build_cjk(include_level2)
        write_css(cjk_rules + latin_rules)
        print(f'\nfonts.css 已写出 -> {OUT_CSS}')
    if not verify():
        sys.exit(1)


if __name__ == '__main__':
    main()
