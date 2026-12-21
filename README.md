# 套色 SEPARATIONS

六幅可以拆开、错位、重新对齐的复古套色画。

- 在线地址：`https://kuisii.github.io/separations/`（GitHub Pages）
- 状态：试印本 · 卷一 · 2026.12

## 这是什么

《套色》是一台在浏览器里运转的小型印刷机：六幅 3:4 的复古装饰插画——**海边市集** / **山间邮局** / **夜航电车** / **湖畔书屋** / **雪后山村** / **黄昏麦田**——每一幅都被代码拆成五块印版：奶油黄、鼠尾草、雾蓝、朱砂、靛墨。一块版只负责一种油墨，只留下属于它的形状、线条与纹样。

页面不加载任何合成好的成品图：你看到的画，是纸、五块版和它们之间的影子，由 Three.js / WebGL 实时叠印出来的。

## 可以玩什么

| 操作 | 说明 |
|---|---|
| 拆版 `E` | 五块印版沿纵深浮起、扇开，露出每块版各印了什么、影子怎么落在下一层纸上 |
| 单版隔离 | 点左侧色块或直接点画面，只留一块版；其余淡到 7.5%。同时显示该版的名称、色值、覆盖率与一段说明；再点一次或按 `Esc` 合回 |
| 错版 `M` | 三种方式：**单版走位**（让其中一块版单独滑开）、**整体偏斜**（所有版一起偏）、**重影**（同一块版再压一次）。拆版后还可以直接**拖动任意一块版**，双击它归位。偏移强度 0.4×–2.0× 可调，右上角读数显示最大套印偏移（mm）；关掉时会「啪」地归位 |
| 手气版 `G` | 随机换一种错版方式、强度与走位版，像师傅随手一放 |
| 重印 `R` | 五块版从不同方向依次飞回、落定，重播一次「套印」 |
| 环境声 | 打开右上角环境声后，每块印版对应一层 WebAudio 合成声音：海边是风铃/树叶/海浪/渡轮汽笛/远处人声；邮局是鸟鸣/远轨/山谷风/邮戳与柜台铃/木屋底噪；电车是双音铃/夜虫/轨道隆隆/远钟/河水夜风；书屋是纸页/芦苇/湖面/白鹭/旧栈桥；雪村是炉火/松枝落雪/雪原风/钟楼钟声/雪橇脚步；麦田是麦浪/风车/旷野风/归鸟/谷仓木门。聚焦某块版时只突出那一层 |
| 换画 `←` `→` | 切换六幅画；顶栏标签在窄屏可横向滚动 |
| 收下这张画 | 用 Canvas 2D 实时排一张 1600 × 2380 的收藏海报 PNG 并下载 |
| 图录 · 验版印 | 把一幅画的五块版都单独看过一遍，图录里对应的那张卡片会盖上「已验五版」印（存在浏览器本地） |

**深链**：页面状态会写进地址栏，可以直接分享某一幅、某一版或某次错版：

```
https://kuisii.github.io/separations/?p=4              # 第 4 幅（湖畔书屋）
https://kuisii.github.io/separations/?p=4&ink=3        # 第 4 幅，单看第 3 版（雾蓝）
https://kuisii.github.io/separations/?p=6&mis=ghost    # 第 6 幅，错版方式=重影（slip / skew / ghost）
https://kuisii.github.io/separations/?p=4&mis=slip&s=1.4   # 单版走位，强度 1.4×
```

`ink` 也接受 `cream` / `sage` / `haze` / `vermilion` / `ink`。

无 WebGL 时自动回退为平面插画；`prefers-reduced-motion` 下关闭开印动画与漂浮。

## 技术栈

- **Three.js r187**（本地 `vendor/`，无构建、无 CDN）
- **WebGL 自定义着色器**：程序化纸纹/纤维/闪点、墨面颗粒、层间柔和投影、桌面软影
- **Canvas 2D**：导出海报排版（自托管字体）
- **WebAudio**：全部环境声与点缀音效程序化合成，无音频文件；6 幅 × 5 层声景
- **分色离线工具** `tools/separate.py`：CIELAB KMeans + 纸色/朱砂保护 + 连通域清理 + 软边 alpha + 投影贴图 + preview/ΔE 报告
- **字体自托管** `tools/build_fonts.py`：Noto Serif SC 400/700（GB2312 全字集）、EB Garamond、Azeret Mono

## 目录

```
套色/
├─ index.html              页面骨架
├─ css/style.css           图录式版式与响应式
├─ js/
│  ├─ main.js              Three.js 场景、印版合成、错版三式、拖拽、深链、导出海报
│  ├─ plates.js            六幅画的数据与墨色分类
│  └─ audio.js             分版环境声引擎（30 层）
├─ assets/
│  ├─ plates/plate-{1..6}.jpg    正式插画（1752×2336）
│  ├─ layers/plate-{1..6}/       meta.json + ink-*.png + shadow-*.png + preview.jpg
│  ├─ fonts.css + fonts/         自托管字体（44 个 woff2，约 3.1 MB）
│  └─ noise.png                  纸面颗粒叠加
├─ vendor/                 three.module.js + three.core.js
├─ tools/
│  ├─ separate.py          分色/拆版工具（输出全尺寸印版）
│  ├─ optimize_layers.py   把全尺寸印版压成网页尺寸（960×1280 / 投影 288×384）
│  ├─ build_fonts.py       字体子集构建
│  ├─ prompt-plate{1..6}.txt    插画生成提示词
│  └─ audio-test.html      环境声测试页
└─ README.md
```

`assets/plates/raw/`、`tools/_test_layers/`、`tools/__pycache__/` 为过程产物，已写进 `.gitignore`，不进线上仓库。

## 本地运行

```powershell
cd 'D:\my own project\everything\工具与作品\套色'
python -m http.server 8899 --bind 127.0.0.1
# 打开 http://127.0.0.1:8899/
```

不能用 `file://` 直接双击打开，ES module 与贴图加载需要 HTTP。

## 重新分版

```powershell
python tools\separate.py --input assets\plates\plate-1.jpg --slug plate-1
# ... plate-2 … plate-6 同理
python tools\optimize_layers.py
```

输出到 `assets/layers/<slug>/`，网页自动读取其中的 `meta.json`。改图后需要重跑对应一幅，并跑一次 `optimize_layers.py` 压缩网页贴图（全尺寸 RGBA 贴图每张约 16 MB 显存，压缩后每幅约 3 MB 磁盘）。

## 重新生成字体（新增生僻字时）

```powershell
python tools\build_fonts.py
python tools\build_fonts.py --verify
```

## 制作说明

- 六幅插画为 AI 辅助绘制的复古装饰插画（Google Flow 生成、人工挑选），沿用雾霾蓝 / 奶油黄 / 鼠尾草绿 / 米白 + 少量朱砂的套色色系；画面中的地点、邮局、电车、书屋、山村与麦田均为虚构。后三幅（04 湖畔书屋 / 05 雪后山村 / 06 黄昏麦田）的提示词见 `tools/prompt-plate{4,5,6}.txt`。
- 拆版、分色、叠印、错版三式、拖拽单版、环境声与海报排版全部由代码完成；没有手工描版，也没有加载任何合成成品图。
- 本作品为个人创意习作，非商业委托。
