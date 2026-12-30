<div align="center">

# Exhibition Paper Wall · 写实展厅学术论文展示墙

**让每一篇已发表论文，挂进你的私人建筑美术馆**

[![GitHub Pages](https://img.shields.io/badge/Deploy-GitHub%20Pages-1a1816?style=flat-square&logo=github)](./.github/workflows/deploy-pages.yml)
[![Zero Backend](https://img.shields.io/badge/Architecture-Zero%20Backend%20Static-99553a?style=flat-square)](#快速开始)
[![PDF.js + QR](https://img.shields.io/badge/Reader-PDF.js%20%2B%20Real%20DOI%20QR-4b6476?style=flat-square)](#核心特性)
[![License: MIT](https://img.shields.io/badge/License-MIT-687d69?style=flat-square)](./LICENSE)

[简体中文](./README.md) · [English](./README_EN.md) · [项目宣传页 (`showcase.html`)](./showcase.html) · [交互展厅 (`index.html`)](./index.html)

</div>

---

## 实景预览

### 1. 建筑展厅主墙（4300K 暖光美术馆模式）
![Exhibition Paper Wall — Warm Gallery Mode](./docs/screenshots/wall-gallery-warm.png)

### 2. 点击纸页丝滑 FLIP 飞出 + 全文多页 PDF 精读与学术档案抽屉
![Silky FLIP PDF Reader & Academic Dossier](./docs/screenshots/reader-silky-pdf.png)

### 3. 配套双语项目宣传页（含 3D 爆炸视图与材质标本柜）
![Promotional Showcase Page](./docs/screenshots/promo-landing.png)

---

## 核心特性

- **7 层真实物理空间架构（Layer 0 – Layer 6）**
  - **Layer 0**：512×512 环形无缝暖白哑光石膏墙 + 左侧安藤式清水混凝土立柱、1px 伸缩缝与 12px 内阴影
  - **Layer 1**：统一 75° 顶置轨道射灯光场，一键切换 **暖光美术馆（4300K）** / **日光展厅（5400K）**
  - **Layer 2**：横向编织不锈钢钢丝、1.5 cm 离墙柔影、透明 PNG 端头锚栓与中段穿丝卡座
  - **Layer 3**：严格 `210 / 297` A4 纸张比例、确定性 `±0.55°` 微倾角、三层投影 + 底部双角重力微翘影、`100gsm` 纸纤维 `multiply` 叠印
  - **Layer 4**：磨砂黑金属长尾夹咬合纸张顶边，拉丝银提手压过钢丝，悬停触发顶部轴心微摆动（Pendulum Hover）
  - **Layer 5**：硬卡纸博物馆展签（10 套出版商矢量标 + 实时可扫 DOI 二维码）+ 锯齿撕裂感莫兰迪和纸胶带角标
  - **Layer 6**：底部单行悬浮毛玻璃控制胶囊（检索、年份/分区筛选、60%–140% 缩放、连续/年份分轨、全景拖拽漫游、一键纯净摄影模式）
- **丝滑取下精读体验（GPU FLIP + PDF.js）**
  - 点击论文后，双长尾夹留在钢丝上，纸页按真实屏幕坐标平滑滑入深色阅读舞台，首页 WebP 无闪烁无缝过渡至 2× 高清视网膜 PDF Canvas
  - 支持连续纸页滚动 / 单页翻阅动画、缩略图侧栏、缩放（`70%–240%` + `Ctrl+滚轮`）、**2.5× 细节放大镜**、`F` 沉浸全屏，以及右侧一键复制 **BibTeX / APA / GB/T 7714** 引用
  - 按 `Esc` 或点击「挂回展墙」反向 FLIP 飞回长尾夹原位
- **双方案纸面渲染**：支持 **真实 PDF 首页 2× 自动渲染（方案 A）** 与 **高仿真双栏学术排版模板（方案 B，适合 Accepted / In Press 论文）**
- **零后端纯本地工作流**：整页拖入 `.pdf` 自动渲染首页并存入 IndexedDB；拖入或导出 `papers.json` 即时同步

---

## 快速开始

### 方式 A：零服务器直接双击打开（最简单）
直接双击打开根目录的 **[`index.html`](./index.html)**（或打开宣传页 **[`showcase.html`](./showcase.html)**）：
- 无需 Python、无需 Node、无需起本地服务器、无任何黑框窗口
- 内置 `file://` 原生适配，点击示例论文即可丝滑阅读全部 19 页 PDF，也可直接拖入自己的 PDF 上墙

### 方式 B：Windows 静默独立桌面窗口
双击 **[`论文展示墙.vbs`](./论文展示墙.vbs)**，自动以 Edge / Chrome `--app` 无地址栏独立应用窗口启动展厅，无命令行窗口且关闭即退出。

### 方式 C：60 秒一键部署到 GitHub Pages
1. 点击本仓库右上角 **Fork**（或作为模板创建你的仓库）
2. 进入仓库 **Settings → Pages → Build and deployment → Source**，选择 **GitHub Actions**
3. 使用下方命令行加入你自己的论文 PDF 并推送到 `main` 分支，内置的 [`.github/workflows/deploy-pages.yml`](./.github/workflows/deploy-pages.yml) 将自动发布：
   - 论文展示墙主页：`https://<your-username>.github.io/<repo-name>/`
   - 项目宣传页：`https://<your-username>.github.io/<repo-name>/showcase.html`

---

## 命令行管理与维护（`gallery.py`）

如需批量通过本地 PDF 生成高清封面并写入 `papers.json`，可使用整合脚本 [`gallery.py`](./gallery.py)（需要 Python 3.10+）：

```bash
# 安装可选工具依赖
pip install numpy pillow pymupdf

# 1. 一键挂上新论文 PDF（自动复制 PDF、2x 渲染 WebP 首页、提取 DOI/标题/作者、更新 papers.json 并重新打包）
python gallery.py add path/to/paper.pdf \
  --journal "Results in Engineering" \
  --publisher "Elsevier" \
  --partition "CAS Q2 / JCR Q1" \
  --impact-factor "6.0" \
  --badge "JCR Q1"

# 2. 手动修改 src/ 源码或 papers.json 后，重新整合单文件 index.html 并同步 file:// 离线包
python gallery.py build

# 3. 可选：重新生成无缝贴图、五金透明 PNG 与出版商 SVG
python gallery.py assets

# 4. 可选：本地 HTTP 预览（模拟 GitHub Pages 环境）
python gallery.py serve --open
```

---

## 项目结构

```text
exhibition-paper-wall/
├── index.html                   # 整合后的单文件主入口（双击直开 / GitHub Pages 直接部署）
├── showcase.html                # 中英双语建筑风项目宣传页（含 3D 7 层交互透视与材质标本柜）
├── 论文展示墙.vbs                # Windows 无黑框静默桌面应用窗口启动器
├── papers.json                  # 论文展墙数据配置文件（支持可视化管理与导入导出）
├── gallery.py                   # 一体化 CLI 工具（add / build / assets / serve）
├── assets/
│   ├── textures/                # 512×512 环形无缝贴图（石膏墙、清水混凝土、100gsm 纸纹）
│   ├── hardware/                # 真透明 RGBA 五金件（黑长尾夹、钢丝端头/中段锚栓）
│   ├── icons/                   # 10 套出版商极简 SVG 徽标
│   ├── vendor/                  # 离线内置 PDF.js + CMap + QRCode 生成库
│   └── data/                    # file:// 离线目录同步镜像
├── covers/                      # 高精度 2x WebP 论文首页图
├── pdfs/                        # 论文 PDF 原文（内置 19 页 BIPV 实测测试论文）
├── src/                         # 模块化 CSS / JS / HTML 源码（gallery.py build 的源文件）
├── docs/screenshots/            # README 与宣传页高清实拍截图
├── tests/                       # pytest + Playwright 双模式（file:// + HTTP）自动化测试
└── .github/workflows/           # GitHub Pages 自动发布与 CI 校验工作流
```

---

## 开发与测试

```bash
pip install -e ".[dev]"
ruff check gallery.py tests
pytest -v
```

自动化测试覆盖全部无缝贴图接缝精度、五金透明通道、SVG 合法性、离线依赖完整性，以及 Playwright 无头浏览器在 **`file://` 双击直开模式** 和 **HTTP 静态模式** 下的 19 页 PDF 渲染与交互全流程。

## License

本项目基于 [MIT License](./LICENSE) 开源，欢迎用于个人学术主页、课题组论文展厅与实验室成果展示。
