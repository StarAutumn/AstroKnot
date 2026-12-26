# ⚠️ 重要声明

本项目为个人业余AI辅助开发项目，主要目的为探索和验证"2/3D数据同步的知识图谱与分布式IDE融合"的概念想法。

- 项目**可运行**，但可能存在未知问题或边界情况
- **深度使用**或用于**商业生产环境**时，请自行评估风险
- 欢迎 fork、修改、提PR，但不承诺提供长期维护支持

> 你已被充分告知。:)

# AstroKnot

<img src="assets/icon.png" alt="AstroKnot" width="128">

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Electron](https://img.shields.io/badge/Electron-29-47848F.svg)](https://www.electronjs.org/)

## 产品定位

AstroKnot 是一个**将知识图谱、分布式 IDE、内置浏览器和日历排班融合为一体的桌面知识管理平台**。核心概念是以 3D 星图或 2D 思维导图的形式组织知识，每个节点都是一个可独立运行的"知识单元"——可以是一篇富文本笔记、一个前端项目（含完整 IDE）、一组多媒体覆盖层，或一个网页剪藏副本。

### 🌟 普通用户：思维导图笔记工具

将知识以 **3D 星图** 的形式呈现，每个节点都是可深度编辑的知识单元：

<img src="assets/1.jpg" alt="AstroKnot" width="800">

<img src="assets/2.jpg" alt="AstroKnot" width="800">

- **2D/3D 视图切换** — 思维导图平面视图与沉浸式 3D 星图自由切换
- **富文本编辑器** — TinyMCE 7 全功能编辑器，支持字体、段落、图片、表格、公式

<img src="assets/3.jpg" alt="AstroKnot" width="800">

- **多媒体插入** — 音频波形可视化、视频编辑、幻灯片放映、手绘绘图
- **知识网络连接** — 节点间连线可视化，构建知识图谱

适合：学生笔记、知识整理、文献管理、思维梳理、项目规划

### 💻 高级用户：前端项目集群平台

每个知识节点可嵌入完整的 **VSCode 风格 IDE**，实现分布式前端开发：

<img src="assets/4.jpg" alt="AstroKnot" width="800">

- **代码沙盒 IDE** — Monaco Editor + 文件树 + 标签页 + esbuild 打包，支持 HTML/CSS/JS 实时预览
- **分布式节点架构** — 每个节点 = 一个独立前端应用，节点间连线 = 模块依赖关系

<img src="assets/5.jpg" alt="AstroKnot" width="800">

- **版本控制系统** — 类 Git 的版本图，支持提交、分支、diff、回滚

<img src="assets/7.jpg" alt="AstroKnot" width="800">

- **内置终端** — node-pty + xterm.js，多标签页，PowerShell/Zsh 自动适配
- **节点级磁盘同步** — 创建/删除/内容自动保存到磁盘，增量同步
- **内置浏览器** — 完整浏览器功能，网页内容一键抓取为知识节点，实现"浏览-采集-整理"闭环

<img src="assets/6.jpg" alt="AstroKnot" width="800">

适合：前端开发者、项目原型设计、多项目并行开发、代码实验、技术学习笔记

---

## 产品概述

| 维度 | 说明 |
|------|------|
| **项目类型** | 个人 AI 辅助开发的知识管理桌面应用 |
| **核心概念** | 将知识节点以 3D 星图/2D 思维导图呈现，每个节点是独立的知识单元 |
| **技术栈** | Electron 29 + Three.js + TinyMCE 7 + Monaco Editor + esbuild-wasm + GitHub REST API |
| **代码规模** | ~410 个源文件，~130,000 行代码（JS 387 + CSS 25 + HTML 1） |
| **模块数量** | 30+ 功能模块，130+ IPC 通道 |
| **部署方式** | Electron 桌面版（完整功能）+ Web 版（浏览器访问，部分受限） |
| **数据存储** | 集中式 `AstroKnot-Data/` 目录，Markdown + JSON 混合格式 |
| **版本控制** | 内置类 Git DAG 版本图，增量存储，内容寻址 blob |
| **AI 集成** | Chat/Agent 双模式，项目上下文感知，多模型切换 |
| **内置应用** | 代码沙盒 IDE、浏览器、文件管理器、回收站、日历排班 |
| **开发状态** | 可运行，单人开发，持续迭代中 |

## 技术架构

基于 **Electron + Three.js** 构建，融合多种专业编辑器引擎：

- 主进程：`main.js` 委托 `main/index.js`，按 IPC 域拆分为 `ipc-window/file/storage/browser/version-graph/emergency/data-settings/github` + `main-terminal`；单实例锁 + 二次启动参数转发（已运行时双击 `.astroknot` 直接切到对应项目）
- 项目文件形态：`project-association.js` 负责 `.astroknot` 入口指针、文件夹图标（`desktop.ini`）与系统关联（HKCU 注册表，无需管理员）；`project-archive.js` 负责 `.astroknot` 单文件容器（ZIP 打包/解包到工作区/保存回写）
- GitHub 云同步：`main/ipc-file/github.js` 封装 GitHub REST API，Token 经 `safeStorage` 加密落盘，支持仓库列表拉取、批量上传（项目/快速笔记/日记/回收站）与按需下载恢复
- 3D 渲染：Three.js 星云粒子、螺旋连线、节点光环、Bloom 辉光（0.5x 分辨率降 GPU 开销）
- 2D 渲染：Canvas 2D 批量绘制（连线按颜色/线宽分组 stroke）、parentMap O(1) 查找、节点颜色 hex 缓存
- 富文本：TinyMCE 7 inline 模式 + Univer 表格 + MathJax/MathLive 公式
- 代码编辑：Monaco Editor（81 种语言）+ esbuild-wasm 打包
- 版本控制：类 Git DAG 版本图，自动快照 + 手动提交
- AI 集成：Chat/Agent 双模式，项目上下文感知，多模型切换
- 内置浏览器：Electron `<webview>` 多进程隔离，独立 partition 会话，网页内容抓取
- 系统级存储文件化：`SystemStorage` 模块接管应用 localStorage，每个 key 对应 `system/storage/` 下的独立 JSON 文件，实时原子写入
- 帧率自适应：90fps 锁帧，50 秒无操作降至 50fps，交互即恢复

## 特性

- **开始首页** — 精美的启动界面，飘带光效动画背景，磨砂玻璃面板，项目列表快速切换，新建/打开项目，Windows 锁屏式滑动动画
- **项目配置持久化** — 自动记忆上次打开的项目和项目列表，重启应用后自动恢复，无需手动选择
- **3D 知识网络** — Three.js 渲染，螺旋连线、星云粒子、节点光环，支持旋转/缩放/平移
- **3D 全息卡片** — 选中卡片节点时显示全息广告牌效果，扫描线 + 边缘辉光 + 状态感知动画
- **2D 思维导图** — 可切换的 2D 视图，自动布局，支持多图层
- **卡片模式** — 节点可切换为卡片显示，直接在 2D/3D 视图中预览富文本内容，支持自由调整大小
- **网页节点** — 节点可变为网页模式，内嵌搜索栏 + iframe 预览网页内容，双击打开内置浏览器
- **富文本编辑器** — 基于 TinyMCE 7，支持字体/段落/样式、图片自由放置、形状、文本框、文件链接、分栏
- **表格编辑器** — 基于 Univer，完整的电子表格编辑能力
- **公式编辑器** — LaTeX 语法，常用符号面板，支持拖拽缩放
- **代码块** — 基于 Monaco Editor，多语言语法高亮，代码片段模板
- **多媒体嵌入** — 音频（WaveSurfer.js 波形可视化 + EQ 均衡器）、视频、幻灯片放映
- **覆盖层系统** — 自由放置图片/形状/文本框/图表/Excel，拖拽缩放旋转
- **绘图工具** — 手绘笔/铅笔/荧光笔/彩虹笔，支持撤销重做
- **新手引导** — 交互式操作驱动引导，自动检测步骤完成，支持跳过
- **标题样式模板** — 内置多套标题样式模板，自定义各级标题字体/间距/缩进
- **字数统计** — 中英文混合字数统计，实时显示
- **历史记录** — 完整的撤销/重做，操作原子化
- **快速笔记** — 独立的富文本笔记列表，支持文本模式和代码模式（Web 项目沙盒）切换；新建笔记自动编号命名（快速笔记1、快速笔记2...），右键支持"添加为节点""打开文件所在位置"
- **项目持久化** — Markdown + JSON 混合格式存储，支持多项目，节点文件夹使用节点名称命名（格式：节点名称_[nodeId前8位]）；快速笔记磁盘文件夹采用与节点一致的命名规范
- **项目文件关联与文件夹图标** — 项目文件夹内置 `{项目名}.astroknot` 入口指针并自动设置 `icon.ico` 文件夹图标；资源管理器双击指针进入项目文件夹，右键文件夹有「用 AstroKnot 打开」，文件夹「打开方式」列表含 AstroKnot（单实例运行时再次双击会转发到已打开窗口并切换项目）
- **`.astroknot` 单文件容器（ZIP）** — 项目右键「📦 导出为 .astroknot 文件」生成可分享的单文件（内部为 ZIP：project.json + nodes/ + sandbox/ + overlays/，不打包指针与 desktop.ini）；双击任意位置的 `.astroknot` 由 AstroKnot 解包到 `system/workspace/` 打开，保存自动回写该文件；放在项目目录里的 `.astroknot` 也会作为项目列出（名称前显示文件图标）
- **项目目录切换** — AstroKnot 菜单「网络项目」面板顶部显示当前项目目录，点 📁 选择文件夹即可切换项目库（默认 `AstroKnot/AstroKnot-Data/projects`），切换后列表只显示新目录中的项目
- **节点文件夹清理** — 节点改名同步重命名磁盘文件夹；删除节点按 `.nodeid` 标记与多目标兜底清理，不残留空文件夹
- **项目星系节点** — 项目类型节点在 3D 中呈现为倾斜星系盘（悬臂/星星/泛光/颜色流转），2D 中为流光节点；双击切换项目带相机前冲动画，富文本笔记链接使用同款星系图标（按节点颜色着色）
- **节点级磁盘同步** — 节点创建/删除/改名实时同步到磁盘，内容自动保存（3s debounce），沙盒文件增量同步
- **版本控制** — 版本图系统，支持提交、分支、diff、回滚，类似 Git 的版本管理（已保存项目存储在 `.versiongraph/`，未保存项目临时存储在 `userData/version-graphs-tmp/`）
- **代码沙盒 IDE** — VSCode 风格迷你 IDE，Monaco Editor + 文件树 + 标签页 + esbuild-wasm 打包，支持 HTML/CSS/JS 实时预览、分屏编辑、面包屑导航、Markdown 预览、Minimap、控制台、终端、全局搜索、本地历史、Emmet 缩写、代码片段模板
- **GitHub 项目导入** — 从 GitHub 仓库导入前端项目到沙盒 IDE，自动解析文件结构
- **本地文件夹导入** — IDE 支持导入本地文件夹到沙盒，自动跳过 `node_modules`/`.git`/`dist`/`build` 等依赖与构建产物目录（单文件 >10MB 亦跳过），避免虚拟文件系统与项目数据膨胀；检测到 `package.json` 时会引导在内置终端执行 `npm install` 重新安装依赖
- **GitHub 云同步** — 菜单栏一键登录（Token 加密存储、显示账号头像），选择仓库后上传/下载全部数据（项目、快速笔记、日记、全局应用库、回收站），支持按分类/条目右键单独下载或删除；上传显示进度条与仓库容量估算
- **打开文件所在位置** — 项目列表、快速笔记、节点右键菜单均可定位到对应磁盘文件夹，快速笔记/节点文件夹使用"名称_短ID"结构便于辨识
- **全局应用库** — 从 GitHub 克隆应用到本地库，支持拖拽插入为节点、独立预览窗口、一键更新
- **内置浏览器** — 基于 Electron `<webview>` 的完整浏览器，多标签页、书签、历史记录、下载管理、阅读模式、暗色模式、密码管理、搜索引擎切换、User-Agent 切换、隐私模式、开发者工具侧边栏、网页内容抓取为知识节点
- **系统级存储文件化** — 所有应用设置通过 `SystemStorage` 模块持久化到 `AstroKnot-Data/system/storage/` 目录（每个 key 一个 JSON 文件），替代 localStorage，跨开发/打包环境一致，启动时同步恢复，实时原子写入
- **启动闪屏** — 应用图标 + 渐变文字 + 地面反光效果
- **天气时钟** — 任务栏显示实时时钟、农历、节气、天气
- **日历排班** — 月/周/日三视图，日程管理，四象限事项，排班（上班规律/手动倒班/规律倒班），法定节假日自动识别，纪念日管理，通知提醒
- **内置终端** — node-pty + xterm.js，多标签页，支持 PowerShell/Zsh，沙盒目录自动作为工作目录
- **双版本部署** — Electron 桌面版（完整功能）+ Web 版（浏览器访问，部分功能受限）
- **自动化测试** — Vitest 单元测试套件，覆盖纯函数、VFS、版本控制、文件图标、GitHub API 等核心逻辑
- **帧率自适应** — 锁定 90fps，用户无操作 50 秒后自动降至 50fps，任意交互立即恢复
- **2D/3D 渲染优化** — 连线批量绘制、Bloom 降分辨率、parentMap 缓存、节点颜色 hex 缓存、连线视锥裁剪 + LOD 降频
- **3D 排列层间距调节** — 图层管理面板标题栏"📏"按钮弹出滑动条，实时调节"3D 按 2D 布局排列"时每层之间的间距，松开自动保存并重排

## 快速开始

**环境要求**：Node.js >= 18

```bash
# 安装依赖
npm install

# 启动
npm start

# 打包为安装程序（Windows）
npm run build

# 运行测试
npm test
```

打包产物在 `dist/` 目录下。

### 国内镜像打包

如果 `npm run build` 因网络问题失败（Electron 下载慢、node-pty 编译缺 Python），使用镜像脚本：

```powershell
# PowerShell 中运行（自动配置国内镜像 + 使用预编译 node-pty）
.\build-with-mirror.ps1
```

该脚本会：
1. 设置 npmmirror 镜像源（Electron、electron-builder-binaries）
2. 清理并重新安装 node-pty 预编译版本（无需 Python）
3. 执行 `npm run build:win`

## 自定义图标

将你的 PNG 图标放到 `assets/icon.png`。应用会自动在以下位置使用：

- 标题栏左上角
- 任务栏 AstroKnot 菜单按钮
- 系统任务栏 / Alt+Tab 切换
- 打包后的 .exe 程序图标
- 启动闪屏

`icon.ico` 同时用作项目文件夹的自定义图标（`desktop.ini`）与 `.astroknot` 文件图标；`.astroknot` 文件/压缩包项目专用图标为 `assets/astroknot-file.ico`（星球图标 + 右下角文件徽标）。

## 项目结构

```
AstroKnot/
├── AstroKnot.js              # 应用入口，顺序导入所有模块并启动
├── index.html                # 主页面（含启动闪屏、自定义标题栏、任务栏等）
├── main.js                   # Electron 主进程入口（仅 require('./main/index.js')）
├── main/                     # 主进程按 IPC 域拆分
│   ├── index.js              #   主启动入口（窗口创建、生命周期、单实例锁、二次启动参数转发、各 IPC 模块注册）
│   ├── project-association.js #  .astroknot 入口指针/系统关联（文件关联、文件夹右键「用 AstroKnot 打开」、打开方式）/文件夹图标/启动参数解析
│   ├── project-archive.js    #   .astroknot 单文件容器（ZIP 打包/解包到工作区/保存回写/来源标记）
│   ├── ipc-window.js         #   窗口控制 IPC（最小化/最大化/关闭/全屏）
│   ├── ipc-file/             #   文件操作 IPC（按功能域拆分为 15 个子模块）
│   │   ├── index.js          #     入口（转发至 coordinator.js）
│   │   ├── coordinator.js    #     汇总所有子模块的 IPC 注册
│   │   ├── project-io.js     #     项目加载/保存/导出/打开外部链接；项目库扫描（含 .astroknot 单文件）、原地保存、导出/打开单文件容器
│   │   ├── project-data.js   #     项目数据读写辅助函数
│   │   ├── node-folder.js    #     节点文件夹创建/删除/写入/定位；.nodeid 标记、节点改名同步重命名、删除兜底
│   │   ├── sandbox-sync.js   #     Sandbox 文件实时同步（写入/删除/重命名）
│   │   ├── quick-notes.js    #     快速笔记 I/O（保存/加载/打开所在文件夹）
│   │   ├── trash.js          #     回收站（移入/列出/恢复/永久删除；压缩包项目同步回收/恢复）
│   │   ├── file-manager.js   #     文件管理器（目录树/读写/增删改/复制移动）
│   │   ├── app-library.js    #     全局应用库（清单/sandbox 读写/入口查找/HTTP 服务）
│   │   ├── ide-fs.js         #     IDE 真实文件系统（导入文件夹/读写/创建项目）
│   │   ├── diary.js          #     日记 I/O（读取/保存/删除/列表）
│   │   ├── github.js         #     GitHub 云同步（Token 验证/仓库列表/上传/下载/清单重建）
│   │   ├── icon.js           #     图标提取（exe/快捷方式图标转 Base64）
│   │   └── helpers.js        #     工具函数（二进制处理/overlay/文件读写辅助）
│   ├── ipc-storage.js        #   系统存储 IPC（SystemStorage 读写）
│   ├── ipc-browser.js        #   内置浏览器 IPC（下载/书签/历史）
│   ├── ipc-version-graph.js  #   版本图 IPC（快照/分支/回滚）
│   ├── ipc-emergency.js      #   应急备份 IPC（崩溃恢复）
│   ├── ipc-data-settings.js  #   数据目录设置 IPC（路径配置/首次引导/项目目录切换）
│   ├── ipc-mobile-sync.js    #   移动端同步 IPC（局域网数据传输）
│   ├── main-terminal.js      #   终端进程管理（node-pty 会话）
│   └── hmr.js                #   开发热更新
├── preload.js                # Electron preload 安全桥接
├── web-api-shim.js           # Web API 兼容层（Electron 环境补丁）
├── modules/systemStorage.js  # 系统级键值存储（接管应用 localStorage，持久化到 system/storage/）
├── data-settings.js          # 数据目录配置管理（首次设置引导、路径 API）
├── package.json              # 项目配置 & electron-builder 打包配置
├── package-lock.json         # npm 依赖锁定文件
├── vitest.config.js          # Vitest 测试框架配置
├── icon.ico                  # Windows 应用图标
├── LICENSE                   # MIT 开源许可证
├── README.md                 # 项目文档
├── .gitignore                # Git 忽略规则
├── .npmrc                    # npm 配置（镜像源等）
├── build-with-mirror.ps1     # 国内镜像打包脚本（解决网络/Python 问题）
├── AstroKnot-Windows.lnk     # Windows 快捷方式
├── AstroKnot-Linux.desktop   # Linux 桌面入口文件
├── AstroKnot-macOS.command   # macOS 桌面入口
├── startAstroKnot-Windows.vbs  # Windows 启动脚本（隐藏终端窗口）
├── startAstroKnot-Linux.sh     # Linux 启动脚本
├── startAstroKnot-macOS.sh     # macOS 启动脚本
│
├── _icon_cache/              # 文件图标缓存（SVG 素材）
│   ├── material-icons/       #   Material Design 风格图标
│   └── vscode-icons/         #   VSCode 风格图标
│
├── assets/                   # 静态资源
│   ├── icon.png              #   应用图标（PNG 格式）
│   └── astroknot-file.ico    #   .astroknot 文件/压缩包项目图标（右下角带文件徽标）
│
├── style/                    # 全局样式
│   └── base.css              #   基础变量、标题栏、闪屏、滚动条
│
├── scripts/                  # 构建脚本
│   └── copy-xterm.js         #   xterm 复制脚本（打包时使用）
│
├── official_website/         # 官网演示页面
│   ├── index.html            #   官网首页
│   └── astroknot-icon.png    #   官网图标
│
├── tests/                    # 自动化测试（Vitest）
│   ├── setup.js              #   全局 mock（window/document/Three.js）
│   ├── versionStore.test.js  #   哈希函数测试
│   ├── virtual-fs.test.js    #   虚拟文件系统全量测试
│   ├── file-icons.test.js    #   文件图标测试
│   ├── github-api.test.js    #   GitHub API 纯函数测试
│   ├── history.test.js       #   撤销/重做测试
│   ├── bundler-pure.test.js  #   打包器纯函数测试
│   └── tree-data-pure.test.js #   TreeData 纯函数测试
│
├── lib/                      # 第三方库
│   ├── monaco/               #   Monaco Editor（含 81 种语言支持）
│   ├── three/                #   Three.js + 后处理 + OrbitControls + CSS2DRenderer
│   ├── esbuild/              #   esbuild-wasm 打包器（browser.js + esbuild.wasm）
│   ├── xterm/                #   xterm.js 终端 + addons（fit + web-links）
│   └── soundtouch-processor.js  # SoundTouch 音频处理
│
└── modules/                  # 核心模块（~370 个源文件）
    │
    ├── # 数据层
    ├── module0_AppState.js        # 全局状态管理器（被所有模块依赖）
    ├── TreeData/                  # 项目/树数据（原 module2，按功能域拆分）
    │   ├── index.js               #   入口 & 统一导出；从资源管理器打开项目、项目目录切换、列表隐藏、项目节点关联解析（id/路径/名称回退）
    │   ├── data-factory.js        #   节点/树数据构造
    │   ├── loadProject.js         #   项目加载（磁盘读取、延迟加载、.astroknot 工作区解析）
    │   ├── persistence.js         #   持久化保存（project.json/project.md）
    │   ├── project-crud.js        #   项目增删改查 & 项目配置（含压缩包项目删除说明）
    │   ├── project-ui.js          #   项目列表 UI（开始首页联动、压缩包项目图标、导出 .astroknot 右键菜单）
    │   └── web-mode.js            #   Web 版模式适配
    ├── module3_History.js         # 撤销/重做历史栈
    ├── module9_FileIO.js          # 文件导入/导出（applyLoadedData 支持 .astroknot 来源路径、导出压缩包）
    ├── nodeDiskSync.js            # 节点级磁盘同步（创建/删除/改名重命名文件夹/内容自动保存）
    ├── emergencyBackup.js         # 应急备份（崩溃恢复、退出保存）
    │
    ├── # 3D 渲染层
    ├── module1_Textures.js        # 纹理生成（光晕纹理）
    ├── VisualComponents/          # 3D 可视化组件（原 module6）
    │   ├── index.js               #   入口 & 统一导出
    │   ├── FlowLines.js           #   螺旋连线 & 折线
    │   ├── LineManager.js         #   连线管理（增删改）
    │   ├── SceneBuilder.js        #   场景构建（从树数据批量生成）
    │   ├── projectTransition.js   #   项目切换相机前冲动画
    │   └── nodes/                 #   节点渲染与交互
    │       ├── index.js           #     入口 & 统一导出
    │       ├── mesh.js            #     节点网格创建/销毁
    │       ├── galaxy.js          #     项目类型节点星系盘（悬臂/星星/泛光/颜色流转）
    │       ├── animations.js      #     节点动画（颜色轮转、状态脉冲）
    │       ├── interaction.js     #     节点交互（选中、悬停、双击切换项目）
    │       ├── textures.js        #     节点纹理生成
    │       ├── label-canvas.js    #     节点名称胶囊纹理绘制
    │       ├── utils.js           #     工具函数
    │       ├── card-billboard.js  #     3D 卡片广告牌（全息卡片效果）
    │       ├── card-canvas.js     #     3D 卡片 Canvas 纹理渲染
    │       ├── card-label.js      #     3D 卡片标签（文字渲染）
    │       └── card-overlay.js    #     3D 卡片 HTML overlay
    ├── module7_SceneInit.js       # 场景初始化（Bloom 辉光、后处理）
    ├── Animation/                 # 动画循环（原 module14，按功能域拆分）
    │   ├── index.js               #   主循环入口（帧调度、2D/3D 分支）
    │   ├── render.js              #   渲染调度
    │   ├── scene-fx.js            #   场景特效（星空/星云/流星）
    │   ├── lines-nodes.js         #   连线/节点动画（光环、脉冲）
    │   ├── node-colors.js         #   节点 HSL 颜色轮转
    │   ├── labels.js              #   标签动画
    │   ├── arrange.js             #   2D/3D 排列动画推进
    │   └── share.js               #   共享状态
    │
    ├── # 交互控制层
    ├── SelectAndEdit/             # 节点选中/编辑（原 module5，按功能域拆分）
    │   ├── index.js               #   入口 & 统一导出
    │   ├── selection.js           #   选择系统（单选/多选/框选联动）
    │   ├── node-ops.js            #   节点编辑操作（改名/尺寸/类型）
    │   ├── connection.js          #   连线系统（自由连线/标签/删除）
    │   ├── delete.js              #   删除操作（节点/连线级联）
    │   ├── collapse.js            #   子树折叠/展开
    │   └── toast.js               #   Toast 提示
    ├── MoveMode/                  # 节点移动模式
    │   ├── index.js               #   入口
    │   ├── LineTooltip.js         #   连线提示
    │   ├── shared.js              #   共享状态
    │   └── move-mode/             #   移动模式核心
    │       ├── index.js           #     入口
    │       ├── move-core.js       #     核心逻辑（拖拽、选中、连线）
    │       ├── clipboard.js       #     剪贴板操作
    │       ├── node-factory.js    #     节点工厂（创建/删除节点）
    │       ├── shared-internal.js #     内部共享状态
    │       └── event-bindings/    #     事件绑定
    │           ├── index.js       #       入口
    │           ├── click-handlers.js       # 点击事件
    │           ├── move-controls.js        # 移动控制
    │           ├── connection-controls.js  # 连线控制
    │           ├── node-context-menu.js    # 节点右键菜单
    │           ├── blank-context-menu.js   # 空白区右键菜单
    │           └── align-buttons.js        # 对齐按钮
    │
    ├── # UI 层
    ├── module4_Confirm.js         # 自定义确认弹窗
    ├── module8_ContextMenu.js     # 右键菜单（节点/空白区域/叠加层）
    ├── module11_QuickNotes.js     # 快速笔记面板
    ├── taskbar.js                 # 底部任务栏（窗口管理）
    ├── StartPage/                 # 开始首页
    │   ├── index.js               #   入口 & 显示/隐藏逻辑（滑动动画）
    │   └── style.css              #   飘带光效、磨砂玻璃、按钮样式
    ├── AppLibrary/                # 全局应用库（GitHub 克隆、应用管理、内置应用）
    │   ├── AppManager.js          #   应用管理器（增删改查、注册内置应用）
    │   ├── AppPanel.js            #   应用列表面板（右键菜单、拖拽、图标）
    │   ├── AppRunner.js           #   应用运行器（独立窗口、iframe 预览、多窗口）
    │   ├── browser/               #   内置浏览器（基于 Electron <webview>）
    │   │   ├── index.js           #     浏览器主入口（工具栏、快捷键、子模块编排）
    │   │   ├── browser.css        #     浏览器全部样式
    │   │   ├── browser-tabs.js    #     多标签页管理（创建/销毁/切换/标题同步/favicon）
    │   │   ├── browser-bookmarks.js #    书签系统（增删查改、文件夹、UI 面板）
    │   │   ├── browser-history.js #     浏览历史（最多 2000 条、搜索、Ctrl+H）
    │   │   ├── browser-download.js #     下载管理器（进度显示、IPC 通信）
    │   │   ├── browser-find.js    #     页面查找（Ctrl+F、上/下一个导航）
    │   │   ├── browser-zoom.js    #     缩放控制（每标签独立、0.3x–3.0x）
    │   │   ├── browser-context-menu.js #  自定义右键菜单（文本/图片/链接/网页转节点）
    │   │   ├── browser-reader.js  #     阅读模式 + 暗色模式强制（CSS 注入）
    │   │   ├── browser-passwords.js #    简易密码管理器（保存/自动填充）
    │   │   ├── browser-node-clip.js #    网页内容抓取为知识节点
    │   │   └── utils.js           #     通用工具（搜索引擎配置、URL 转换、UA 列表）
    │   ├── ide/                   # 代码沙盒 IDE（VSCode 风格，独立内置应用）
    │   │   ├── app.js             #    IDE 应用类（生命周期、虚拟节点创建）
    │   │   ├── ide.css            #    IDE 全部样式（菜单栏、标签页、预览等）
    │   │   ├── index.js           #    入口协调器（统一导出公共 API）
    │   │   ├── state.js           #    集中管理模块级共享状态变量（40+ 变量）
    │   │   ├── window-init.js     #    窗口初始化 & 功能模块协调（事件绑定、菜单栏、拖拽）
    │   │   ├── editor-lifecycle.js #   编辑器生命周期（预览运行/保存/命令面板/Markdown/图片预览）
    │   │   ├── ide-components.js  #    IDE 组件初始化/销毁（VFS、文件树、标签页、Monaco、各模块）
    │   │   ├── container-mode.js  #    容器模式（AppRunner modal 内初始化/销毁、DOM 还原）
    │   │   ├── real-fs.js         #    真实文件系统操作（打开文件夹、读写、保存快捷键）
    │   │   ├── core/              #    核心模块
    │   │   │   ├── virtual-fs.js  #      虚拟文件系统（多文件管理、HTML 迁移、磁盘同步）
    │   │   │   ├── context.js     #      共享上下文（DOM 引用、事件总线、动作注册）
    │   │   │   ├── bundler.js     #      esbuild-wasm 打包器（模块打包、CSS/JS 热注入）
    │   │   │   ├── github-api.js  #      GitHub API（仓库克隆、文件树解析）
    │   │   │   └── file-icons.js  #      文件图标映射（VSCode/Material 风格）
    │   │   ├── editors/           #    编辑器组件
    │   │   │   ├── file-tree.js   #      文件树（右键菜单、新建/删除/重命名、拖拽）
    │   │   │   ├── tabs.js        #      文件标签页（拖拽排序、关闭、预览标签保留）
    │   │   │   ├── monaco-editor.js #     Monaco 编辑器集成（语法高亮、Emmet、热更新监听）
    │   │   │   ├── search.js      #      全局文件搜索（Ctrl+Shift+F、结果列表）
    │   │   │   └── terminal.js    #      内置终端（node-pty + xterm.js）
    │   │   ├── layout/            #    布局组件
    │   │   │   ├── menubar.js     #      菜单栏（文件/编辑/视图/帮助、事件委托点击）
    │   │   │   ├── statusbar.js   #      状态栏（当前文件、行号、模式切换按钮）
    │   │   │   ├── resize.js      #      分隔条拖拽（预览宽度、侧边栏宽度）
    │   │   │   ├── breadcrumb.js  #      面包屑导航（路径层级、点击跳转）
    │   │   │   └── activity-bar.js #     活动栏（侧边面板切换、预览标签管理）
    │   │   ├── panels/            #    面板组件
    │   │   │   ├── console.js     #      控制台（对象展开、过滤、错误徽标）
    │   │   │   ├── preview.js     #      预览区域（iframe 运行、热注入、GPU 资源清理）
    │   │   │   ├── markdown-preview.js #  Markdown 预览面板
    │   │   │   ├── image-preview.js #     图片预览面板
    │   │   │   ├── split-editor.js #      分屏编辑器（第二 Monaco 实例）
    │   │   │   └── github-import.js #     GitHub 导入面板（仓库 URL 输入、进度显示）
    │   │   └── features/          #    功能模块
    │   │       ├── settings.js    #      设置面板（编辑器配置、主题）
    │   │       ├── commands.js    #      命令面板（Ctrl+Shift+P、快捷键注册）
    │   │       ├── auto-run.js    #      自动运行（内容变更触发预览、自动保存）
    │   │       ├── file-ops.js    #      文件操作（保存、导出、磁盘同步、剪贴板）
    │   │       ├── template-history.js #  模板/历史面板
    │   │       └── history.js     #      本地历史记录（快照、diff、回滚）
    │   ├── trash/                 # 回收站
    │   │   ├── index.js           #   回收站 UI（恢复、永久删除、清空）
    │   │   └── trash.css          #   回收站样式
    │   └── file-manager/          # 文件管理器
    │       ├── index.js           #   文件浏览器（目录浏览、文件操作）
    │       └── file-manager.css   #   文件管理器样式
    │
    ├── # 视图切换层
    ├── 2DView/                    # 2D 思维导图视图
    │   ├── index.js               #   入口 & 布局算法
    │   ├── Core.js                #   核心绘制
    │   ├── Layout.js              #   树形布局引擎（纯函数，可独立测试）
    │   ├── shared.js              #   共享常量
    │   ├── style.css              #   视图样式
    │   ├── interaction/           #   交互子系统
    │   │   ├── index.js           #     入口
    │   │   ├── mouse-events.js    #     鼠标事件（点击/拖拽/双击/滚轮）
    │   │   ├── hit-tests.js       #     命中检测（节点/连线/卡片区域）
    │   │   ├── view-controls.js   #     视图控制（平移/缩放/居中）
    │   │   ├── context-menu.js    #     右键菜单
    │   │   ├── card-overlays.js   #     卡片 overlay 交互（点击/滚动）
    │   │   ├── free-draw.js       #     自由绘图
    │   │   ├── box-select.js      #     框选
    │   │   ├── auto-layout.js     #     自动布局
    │   │   ├── align.js           #     对齐操作
    │   │   ├── group-nodes.js     #     分组操作
    │   │   └── coordinate-utils.js #    坐标工具
    │   └── render/                #   渲染子系统
    │       ├── index.js           #     入口
    │       ├── draw.js            #     主绘制循环
    │       ├── node-renderers.js  #     节点渲染（普通/卡片/网页）
    │       ├── edge-renderers.js  #     连线渲染
    │       ├── scene-renderers.js #     场景渲染（网格/背景）
    │       ├── shape-utils.js     #     图形工具（圆角矩形等）
    │       ├── visibility.js      #     可见性计算（折叠/图层）
    │       └── frame-state.js     #     帧状态管理
    ├── LayerManager/              # 图层管理
    │   └── index.js               #   图层创建/切换/排序
    │
    ├── # 鱼骨图
    ├── Fishbone/                  # 鱼骨图（主干/分支手绘结构，2D/3D 双视图）
    │   ├── index.js               #   入口 & 统一导出
    │   ├── mode.js                #   模式管理（进入/退出鱼骨模式）
    │   ├── state.js               #   绘制状态（拖拽/选中/3D 画线帧）
    │   ├── render2d.js            #   2D 渲染 & 节点连接投影
    │   ├── render3d.js            #   3D 渲染（管线/封口球/排列落位）
    │   ├── interaction.js         #   3D 交互（画线/拖拽/点选）
    │   ├── ops.js                 #   干线操作（增删/复制/折叠/改名）
    │   ├── visibility.js          #   显隐管理（隐藏缓存）
    │   └── context-menu.js        #   鱼骨右键菜单
    │
    ├── # 版本控制层
    ├── versionGraph/              # 版本控制系统
    │   ├── versionGraph.js        #   提交/分支/diff 核心逻辑
    │   ├── versionStore.js        #   版本数据持久化（hash、blob 存储）
    │   ├── versionAutoSave.js     #   自动保存 & 定时快照
    │   ├── versionMap.js          #   版本图可视化（Canvas 渲染）
    │   └── versionAtmosphere.js   #   版本图 3D 氛围效果
    │
    ├── # 引导层
    ├── Guide/                     # 新手引导
    │   ├── index.js               #   入口 & 引导生命周期
    │   ├── GuideCore.js           #   状态机 & 步骤定义
    │   ├── GuideOverlay.js        #   高亮遮罩 & 提示气泡
    │   ├── Guide3D.js             #   3D 场景交互检测
    │   ├── GuideTutorial.js       #   教程项目数据 & 空项目检测
    │   └── style.css              #   引导样式
    ├── DataSetup/                 # 数据目录首次设置
    │   ├── index.js               #   引导用户选择数据存储位置
    │   └── style.css              #   设置引导样式
    │
    ├── # 基础设施
    ├── hot-update.js              # 开发热更新（HMR）
    ├── StressTest.js              # 性能压力测试工具
    │
    ├── # UI 组件库
    ├── UI/                        # UI 组件
    │   ├── index.js               #   入口 & 绑定汇总
    │   ├── shared.js              #   共享工具函数
    │   ├── shared.css             #   共享样式
    │   ├── style.css              #   全局 UI 样式
    │   ├── Window.js              #   窗口管理 & AstroKnot 菜单
    │   ├── Window.css             #   窗口管理样式
    │   ├── Toolbar/               #   工具栏（按功能拆分为子模块）
    │   │   ├── index.js           #     协调器（导出 bindToolbarButtons）
    │   │   ├── settings-popup.js  #     设置弹窗（HTML 模板、滑块绑定）
    │   │   ├── toolbar-buttons.js #     工具栏按钮（缩放/保存/加载/标签/新建项目）
    │   │   ├── github-login.js    #     GitHub 云同步面板（登录/仓库/文件树/上传下载/隐藏仓库）
    │   │   └── version-map-modal.js #   版本时间线弹窗
    │   ├── Toolbar.css            #   工具栏样式
    │   ├── Search.js              #   搜索（节点/项目）
    │   ├── Search.css             #   搜索样式
    │   ├── Keyboard.js            #   键盘快捷键 & 输入框防冲突
    │   ├── Resize.js              #   面板缩放
    │   ├── Theme.js               #   主题切换
    │   ├── Theme.css              #   主题切换样式
    │   ├── Dock.js                #   快捷启动 Dock
    │   ├── Dock.css               #   快捷启动 Dock 样式
    │   ├── ArrangeAnimation.js    #   布局动画
    │   └── window-manager.js      #   窗口管理器（模态窗口、应用窗口）
    │
    ├── # 日历子系统
    ├── calendar/                  # 日历子系统（时钟/天气/农历/节气/排班）
    │   ├── index.js               #   模块入口（initTaskbarClock）
    │   ├── calendar.css           #   日历样式
    │   ├── shared-state.js        #   跨模块共享状态
    │   ├── lunar-utils.js         #   农历/节气/节日/时辰
    │   ├── schedule-store.js      #   日程数据层 + 冲突检测
    │   ├── schedule-forms.js      #   表单/右键菜单/对话框
    │   ├── schedule-import.js     #   日程导入
    │   ├── calendar-popup.js      #   三视图渲染 + 弹窗交互
    │   ├── weather.js             #   天气组件
    │   ├── diary-store.js         #   日记数据层
    │   ├── diary-editor.js        #   日记编辑器
    │   ├── diary-context-menu.js  #   日记右键菜单
    │   ├── shift-store.js         #   排班数据层（班表/班次类型/节假日）
    │   ├── shift-form.js          #   排班编辑表单（规律/手动/倒班）
    │   ├── shift-types-store.js   #   班次类型管理（白班/夜班/休息/自定义）
    │   ├── holidays-store.js      #   法定节假日 & 调休数据（2024-2026）
    │   ├── items-tabs-store.js    #   事项标签页管理
    │   ├── add-tab-form.js        #   新增标签页表单
    │   ├── anniversary-store.js   #   纪念日数据层
    │   ├── anniversary-view.js    #   纪念日视图
    │   ├── anniversary-form.js    #   纪念日编辑表单
    │   └── notification-store.js  #   通知提醒数据层
    │
    └── # 富文本编辑器
    └── richEditor/                # 富文本编辑器（TinyMCE 7 + Univer + 覆盖层系统）
        ├── index.js               #   模块入口
        ├── style.css              #   编辑器样式
        ├── shared-state.js        #   编辑器内部状态
        ├── dom-refs.js            #   DOM 引用缓存
        ├── utils.js               #   工具函数（Toast/颜色）
        ├── word-count.js          #   字数统计（中英文混合）
        ├── heading-templates.js   #   标题样式模板管理
        ├── lists.js               #   列表功能（项目符号/编号/多级）
        ├── content-style.js       #   编辑器内容 CSS（含 sup/sub/分栏）
        ├── images-files.js        #   图片/文件管理 & 右键菜单
        ├── insert-toc.js          #   右键添加到目录
        ├── toc.js                 #   目录/大纲侧边栏
        ├── tree-panel/            # 节点树 2D 面板（Canvas 渲染，按功能域拆分）
        │   ├── index.js           #   入口 & 平移/缩放调度
        │   ├── render.js          #   Canvas 绘制循环
        │   ├── draw-nodes.js      #   节点/连线绘制
        │   ├── interact.js        #   交互（点击/拖拽/双击）
        │   ├── layer-strip.js     #   图层条
        │   └── share.js           #   共享状态
        │
        ├── content-io/            # 内容读写子系统
        │   ├── index.js           #   入口 & 聚合导出
        │   ├── editor-content-io.js #  内容保存/加载、sandbox/普通UI切换、标签页管理
        │   ├── editor-tabs.js     #   编辑器标签页（多节点切换、z-index 管理）
        │   ├── split-screen.js    #   分屏预览（宽度拖拽、iframe 预览）
        │   ├── modal-window.js    #   窗口三态控制（最大化/最小化/恢复、动画）
        │   └── modal-window.css   #   窗口样式
        │
        ├── core/                  # 内核
        │   ├── init.js            #   TinyMCE 7 初始化 & 事件绑定
        │   ├── editor-events.js   #   编辑器事件（右键/拖放/搜索/缩放/截图粘贴）
        │   ├── annotations.js     #   文字批注（半透明高亮 + 富文本便签卡片）
        │   ├── table-resize.js    #   表格列宽/行高拖拽调整
        │   ├── code-blocks.js     #   代码块 & Monaco Editor
        │   ├── formula.js         #   公式编辑器（LaTeX + MathLive）
        │   ├── video-editor.js    #   视频编辑器
        │   ├── ffmpeg-service.js  #   FFmpeg 服务（视频处理）
        │   ├── toolbar-buttons.js #   工具栏按钮注册
        │   ├── toolbar-layout.js  #   工具栏布局
        │   ├── tinymce-editor.css #   TinyMCE 编辑器样式（深色/浅色主题）
        │   ├── monaco-code-editor.css # Monaco 代码块样式
        │   ├── formula-editor.css #   公式编辑器样式
        │   ├── overlay.css        #   覆盖层通用样式
        │   ├── univer-table.css   #   Univer 表格样式
        │   ├── video-editor.css   #   视频编辑器样式
        │   │
        │   ├── toolbar/           # 工具栏子模块（按标签页拆分）
        │   │   ├── galaxy-icon-svg.js       # 项目星系节点图标 SVG（笔记链接/插入菜单按节点颜色着色）
        │   │   ├── toolbar-home.js          # 开始
        │   │   ├── toolbar-home-font/       # 字体/颜色/上标下标/渐变（按功能拆分）
        │   │   │   ├── index.js             #     入口（汇总注册）
        │   │   │   ├── shared.js            #     共享工具（简繁转换、OpenCC）
        │   │   │   ├── font-data.js         #     字体数据
        │   │   │   ├── register-font-family.js  # 字体族
        │   │   │   ├── register-font-size.js    # 字号
        │   │   │   ├── register-color-picker.js # 颜色选择器
        │   │   │   ├── register-underline.js    # 下划线
        │   │   │   ├── register-emphasis.js     # 着重号
        │   │   │   ├── register-char-spacing.js # 字间距
        │   │   │   ├── register-char-border.js  # 文字边框
        │   │   │   ├── register-char-convert.js # 简繁/拼音转换
        │   │   │   ├── register-change-case.js  # 大小写转换
        │   │   │   ├── register-pinyin.js       # 拼音注音
        │   │   │   └── textbox-utils.js     #     文本框工具
        │   │   ├── toolbar-home-edit.js     # 编辑
        │   │   ├── toolbar-home-paragraph.js # 段落
        │   │   ├── toolbar-insert.js        # 插入（图片/文件/公式/图表/音视频）
        │   │   ├── toolbar-shape-format.js   # 图形格式
        │   │   ├── toolbar-draw.js          # 绘图工具
        │   │   ├── toolbar-doc-layout.js    # 文档布局（分栏/纸张）
        │   │   └── toolbar-view.js          # 视图（页面/网页/深色模式）
        │   │
        │   └── overlay/           # 覆盖层系统
        │       ├── index.js              #   入口
        │       ├── overlay-images.js     #   覆盖层管理 & 右键菜单
        │       ├── overlay-image.js      #   图片覆盖层
        │       ├── overlay-image-editor.js #  图片编辑器
        │       ├── overlay-shapes.js     #   形状覆盖层
        │       ├── overlay-block.js      #   区块覆盖层（组合元素）
        │       ├── overlay-document.js   #   文档覆盖层（嵌入外部文档）
        │       ├── overlay-textbox.js    #   文本框覆盖层
        │       ├── overlay-chart.js      #   图表覆盖层
        │       ├── overlay-chart-editor.js #  图表编辑器
        │       ├── overlay-excel.js      #   电子表格覆盖层
        │       ├── overlay-excel-editor.js #  电子表格编辑器
        │       ├── overlay-audio.js      #   音频覆盖层
        │       ├── overlay-audio-editor.js #  音频编辑器（EQ/压缩/混响）
        │       ├── overlay-video.js      #   视频覆盖层
        │       └── overlay-slides.js     #   幻灯片页
```

## 架构分层

| 层 | 模块 | 职责 |
|----|------|------|
| 主进程层 | `main.js`, `main/` | Electron 主进程入口、窗口生命周期、单实例与二次启动转发、按 IPC 域拆分（窗口/文件/存储/浏览器/版本图/应急备份/终端/GitHub 云同步），以及 `.astroknot` 入口指针/系统关联（`project-association.js`）与单文件容器（`project-archive.js`） |
| 数据层 | `module0`, `module2`, `module3`, `module9`, `nodeDiskSync.js`, `emergencyBackup.js` | 状态管理、数据持久化、历史记录、文件 IO、节点级磁盘同步、应急备份 |
| 版本控制层 | `versionGraph/` | 版本图系统（提交、分支、diff、回滚、自动保存） |
| 3D 视图层 | `module1`, `VisualComponents/`, `module7`, `module14` | 纹理、3D 组件（含卡片全息效果）、场景初始化、动画 |
| 交互控制层 | `module5`, `MoveMode/` | 节点选中/编辑、拖拽移动、节点创建/剪贴板/右键菜单事件 |
| UI 层 | `module4`, `module8`, `module11`, `UI/`, `richEditor/`, `taskbar.js`, `StartPage/`, `AppLibrary/` | 弹窗、菜单、编辑器、窗口管理、开始首页、全局应用库 |
| 浏览器层 | `AppLibrary/browser/` | 内置浏览器（多标签页、书签、历史、下载、阅读模式、密码管理、网页转节点） |
| 引导层 | `Guide/` | 新手引导、教程项目 |
| 视图切换 | `2DView/`, `LayerManager/` | 2D 思维导图、图层管理 |
| 基础设施 | `hot-update.js`, `StressTest.js`, `DataSetup/`, `modules/systemStorage.js`, `tests/` | 开发热更新、性能测试、数据目录设置、系统级键值存储、自动化测试 |

## 模块依赖关系

> 核心原则：所有模块通过 `import` 显式依赖，无全局污染。`module0_AppState` 是唯一被几乎所有模块依赖的核心对象。

### 依赖总览

| 模块 | 直接依赖 | 说明 |
|------|----------|------|
| `module0` | 无 | 基础模块，被所有其他模块依赖 |
| `module1` | `module0` | 纹理生成 |
| `module2` | `module0`, `module4`, `VisualComponents/` | 项目管理 & 持久化 |
| `module3` | `module0`, `module2`, `VisualComponents/`, `module8` | 历史记录 |
| `module4` | 无 | 独立确认弹窗 |
| `module5` | `module0`, `module3`, `module4`, `module2`, `VisualComponents/` | 节点编辑 |
| `VisualComponents/` | `module0` | 3D 组件（节点网格、连线、场景构建、卡片全息效果） |
| `module7` | `module0`, `module1` | 场景初始化 |
| `module8` | `module0`, `module2`, `VisualComponents/`, `module5` | 右键菜单 |
| `module9` | `module0`, `module2`, `VisualComponents/`, `module5` | 文件 IO |
| `module11` | `module0`, `module2`, `module4` | 快速笔记 |
| `module14` | `module0` | 动画循环 |
| `versionGraph/` | `module0`, `module2` | 版本控制系统（提交、分支、diff） |
| `Guide/` | `module0`, `UI/` | 新手引导 |
| `richEditor/` | `module0`, `module2`, `UI/` | 富文本编辑（含 sandbox IDE） |
| `UI/Toolbar/github-login.js` | `module0`, `module2`, `module11` | GitHub 云同步面板（登录、仓库、文件树、上传/下载） |
| `UI/` | `module0`, `module2`, `module3`, `module5`, `module9`, `richEditor/` | UI 组件 |
| `MoveMode/` | `module0`, `module2`, `module3`, `module5`, `VisualComponents/`, `module8`, `richEditor/` | 移动模式 |
| `2DView/` | `module0`, `module2`, `module5`, `VisualComponents/`, `module8`, `richEditor/` | 2D 视图 |
| `LayerManager/` | `module0` | 图层管理 |
| `taskbar.js` | 无 | 独立任务栏 |
| `hot-update.js` | `module0` | 热更新 |
| `AppLibrary/` | `module0`, `module2`, `richEditor/` | 全局应用库、IDE、浏览器、回收站、文件管理器 |

### 典型依赖链

- **添加新节点**：`module5` → `VisualComponents/`（创建网格）→ `module2`（保存数据）→ `module3`（记录历史）
- **撤销操作**：`UI/` → `module3` → `VisualComponents/`（重建场景）→ `module2`（恢复数据）
- **右键菜单调整**：`module8` → `VisualComponents/`（更新视觉）→ `module2`（保存数据）

### 添加新模块

1. 仅与 `appState` 交互 → 依赖 `module0`
2. 需要操作节点树/项目 → 额外依赖 `module2`
3. 需要创建/销毁 3D 对象 → 依赖 `VisualComponents/`
4. 需要历史记录支持 → 使用 `module3` 的 `withHistory` 装饰器
5. 需要主进程能力（文件/终端/系统 API）→ 在 `main/` 下新建 `ipc-*.js`，通过 `bind*IPC(mainWindow)` 注册
6. 在 `AstroKnot.js` 中导入并调用初始化函数

## 使用指南

### 开始首页

- **启动界面**：无项目时自动显示，飘带光效动画背景，磨砂玻璃面板
- **新建项目**：点击"新建项目"按钮创建新知识网络
- **打开项目**：点击"打开项目"按钮加载外部项目文件
- **最近项目**：点击项目列表中的项目快速切换，或点击"打开"按钮
- **退出应用**：右下角电源按钮退出应用
- **滑动动画**：新建/打开项目时页面向上滑出，删除最后一个项目时页面从上方滑入

### 3D 视图

- **旋转**：鼠标左键拖拽
- **缩放**：鼠标滚轮
- **平移**：鼠标右键拖拽
- **选中节点**：左键点击
- **编辑节点**：双击节点打开富文本编辑器（卡片/网页节点双击行为不同，见下方）
- **右键菜单**：右键点击节点或空白区域
- **移动节点**：右键菜单 → 移动，拖拽到目标位置
- **图层切换**：工具栏图层按钮切换不同图层

### 卡片模式

- **切换为卡片**：右键节点 → "📋 切换为卡片"，节点变为可预览富文本内容的卡片
- **切换为网页节点**：右键节点 → "变为网页节点"，节点变为网页模式，内嵌搜索栏 + iframe
- **卡片大小调整**：拖拽卡片四边或四角（8px 边缘区域），光标自动变为调整样式
- **2D 视图卡片**：正文区域可滚动阅读，滚轮不触发画布缩放；标题栏/边框区域可拖拽移动
- **3D 视图卡片**：选中卡片节点时显示全息广告牌效果（扫描线 + 辉光），鼠标滚轮可滚动卡片内容
- **网页节点**：搜索栏自动检测 URL（含 `.` 且无空格自动加 `https://`），否则使用 Bing 搜索
- **双击网页节点**：打开内置浏览器浏览完整网页（部分网站因 iframe 限制无法在卡片中显示）

### 富文本编辑器

- **开始菜单**：字体、段落、样式、编辑
- **插入菜单**：图片（自由放置）、形状、文本框、文件链接、公式、代码块、表格、图表、音频、视频
- **布局菜单**：分栏（1-3 栏）、纸张大小
- **绘图工具**：手绘笔/铅笔/荧光笔，支持自定义颜色和线宽
- **插入的图片/形状/文本框**：选中后可拖拽移动、缩放、旋转，右键可设置属性
- **文件链接**：插入后右键可设置上标/下标/按钮颜色
- **Overlay 覆盖层**：图片/形状/文本框/图表/Excel/音频/视频/幻灯片，自由放置

### 节点树

- 左侧面板显示节点树 2D 视图（Canvas 渲染）
- 支持拖拽平移、滚轮缩放
- 双击节点打开编辑器
- 支持图层隔离显示

### 其他

- **AstroKnot 菜单**：底部任务栏左侧按钮，打开项目面板 & 快速笔记 & 全局应用库
- **项目目录**：菜单「网络项目」面板顶部显示当前项目目录，点右侧 📁 选择文件夹即可切换项目库（默认 `AstroKnot/AstroKnot-Data/projects`），切换后列表只显示新目录中的项目（当前打开的项目仍保留在内存中可继续保存）
- **导出/打开 `.astroknot`**：项目列表右键「📦 导出为 .astroknot 文件」；菜单 📂「加载网络」文件框（显示 `.astroknot` 文件）或在资源管理器直接双击 `.astroknot` 打开，保存自动回写该文件；项目目录里的 `.astroknot` 会作为项目列出（名称前带文件图标）
- **快速笔记**：独立的富文本笔记，新建自动编号命名（快速笔记1、快速笔记2...），支持标签页，可在文本模式（TinyMCE）和代码模式（Web 项目沙盒 IDE）之间切换，右键可"📌 添加为节点"或"📂 打开文件所在位置"
- **2D 思维导图**：工具栏切换 2D 视图
- **Dock 快捷启动**：底部 Dock 栏，支持拖放文件/文件夹
- **天气 & 农历**：任务栏右侧时钟，右键可设置城市
- **日历排班**：月/周/日三视图，支持排班（上班规律自动识别法定节假日和调休、手动倒班、规律倒班循环），四象限事项管理，纪念日管理，通知提醒
- **版本控制**：工具栏版本图按钮，查看提交历史、创建分支、回滚到历史版本、查看 diff
- **代码沙盒 IDE**：右键节点 → "💻 以 HTML 方式打开"，进入 VSCode 风格 IDE，支持实时预览、控制台、全局搜索；也可双击应用栏 IDE 图标独立打开
- **GitHub 项目导入**：IDE 菜单栏 → 文件 → 从 GitHub 导入，输入仓库 URL 自动克隆到沙盒
- **GitHub 云同步**：AstroKnot 菜单 → GitHub 按钮（登录后显示账号头像）→ 登录（输入 Personal Access Token，需 `repo` 权限）→ 选择仓库
  - **⬆️ 上传数据到云端**：将项目、快速笔记、日记、全局应用库、回收站等上传到所选仓库（需选择对应分类）
  - **⬇️ 从云端恢复**：整仓恢复，或右键单个分类/条目单独下载到本地
  - **删除**：右键云端条目可删除；仓库也可隐藏（🙈）或删除
  - **快速笔记/日记下载后自动重建本地清单与索引**，下载完成即可在列表中看到
- **打开文件所在位置**：项目列表、快速笔记、3D 节点右键菜单 → "📂 打开文件所在位置"，在文件管理器中定位到该数据对应的磁盘文件夹
- **全局应用库**：AstroKnot 菜单 → 应用栏，从 GitHub 克隆应用，拖拽插入为节点或独立预览
- **内置浏览器**：AstroKnot 菜单 → 应用栏 → 双击"内置浏览器"打开
  - **多标签页**：标签栏右侧"+"新建标签，支持拖拽排序、右键关闭
  - **书签**：地址栏星标按钮添加书签，支持文件夹分组
  - **历史记录**：Ctrl+H 打开历史面板，按日期分组，支持搜索
  - **下载管理**：下载时自动弹出下载面板，显示进度
  - **页面查找**：Ctrl+F 查找栏
  - **缩放**：Ctrl+滚轮 或 Ctrl +/- 缩放页面（0.3x–3.0x）
  - **阅读模式**：工具栏阅读模式按钮，隐藏广告/侧边栏，优化正文排版
  - **暗色模式**：工具栏暗色模式按钮，强制网页暗色显示
  - **搜索引擎**：地址栏下拉切换百度/Google/Bing/DuckDuckGo
  - **隐私模式**：独立 partition，不记录历史，退出自动清理
  - **开发者工具**：右键 → 检查元素，以右侧可调侧边栏形式打开
  - **网页转节点**：右键 → "🌐 转为 Web 项目节点（整页）"或"📄 转为知识节点（文本）"，将网页内容抓取为 3D 场景中的知识节点
- **文件管理器**：AstroKnot 菜单 → 应用栏 → 双击"文件管理器"打开，系统文件浏览
- **回收站**：AstroKnot 菜单 → 应用栏 → 双击"回收站"打开，恢复或永久删除已删除项目
- **节点命名规范**：新建根节点自动命名为"根节点1、根节点2..."，新建子节点自动命名为"子节点1、子节点2..."（全局序号）
- **节点文件夹命名**：保存项目时节点文件夹以"节点名称_[nodeId前8位]"格式命名，直观易读
- **新手引导**：首次打开空项目时自动启动，交互式引导完成基本操作

## 技术栈

| 技术 | 用途 |
|------|------|
| **Electron** 29 | 桌面应用框架（无边框窗口） |
| **Three.js** 0.128 | 3D 渲染（节点、粒子、辉光） |
| **TinyMCE** 7 | 富文本编辑器（inline 模式） |
| **Univer** 0.25 | 电子表格编辑器 |
| **Monaco Editor** | 代码块编辑器（81 种语言） |
| **MathJax** 3 | LaTeX 公式渲染 |
| **MathLive** | WYSIWYG 公式编辑器 |
| **WaveSurfer.js** 7 | 音频波形可视化 |
| **FFmpeg.wasm** | 浏览器端视频处理 |
| **highlight.js** | 代码语法高亮 |
| **html2canvas** | DOM 截图 |
| **SoundTouchJS** | 音频变速/变调处理 |
| **Fabric.js** | 画布/遮罩操作 |
| **node-pty** | 终端进程管理（PowerShell/Zsh） |
| **xterm.js** | 终端 UI 渲染 |
| **esbuild-wasm** | 浏览器端模块打包 |
| **Vitest** | 自动化测试框架 |

## 数据存储架构

AstroKnot 将所有用户数据集中存储在 `AstroKnot-Data/` 目录下，支持自定义位置，应用移动后自动重新定位：

```
AstroKnot-Data/
├── system/                      # 系统数据
│   ├── settings.json            #   数据目录配置（路径、相对位置、项目目录 projectsDir）
│   ├── storage/                 #   系统级键值存储（替代 localStorage，每个 key 一个 JSON 文件）
│   ├── emergency-backups/       #   应急备份（崩溃恢复）
│   ├── sandbox-tmp/             #   未保存项目的临时沙盒
│   ├── workspace/               #   .astroknot 单文件项目解包工作区（按文件路径 hash 分目录，含 .astroknot-archive.json 来源标记）
│   ├── open-project-folder.vbs  #   双击 .astroknot 指针时用资源管理器打开所在项目文件夹的脚本
│   └── version-graphs-tmp/      #   未保存项目的版本图临时数据
├── projects/                    # 用户项目目录（可在菜单里切换；每个项目一个文件夹，也可直接放入 .astroknot 单文件）
│   ├── <project-name>/          #   文件夹形态项目
│   │   ├── <project-name>.astroknot # 项目入口指针（JSON，标识这是 AstroKnot 网络项目）
│   │   ├── desktop.ini          #   文件夹自定义图标（IconResource 指向 icon.ico，隐藏+系统属性）
│   │   ├── project.json         #   项目核心数据（节点树、连线、位置、图层、相机视角、层间距、树边标签等）
│   │   ├── project.md           #   人类可读项目摘要（自动生成）
│   │   ├── .versiongraph/       #   内置版本图（类 Git DAG，增量 + 内容寻址 blob）
│   │   │   ├── graph.json       #     版本节点/分支关系
│   │   │   └── blobs/           #     内容寻址数据块
│   │   └── nodes/               #   节点数据（文件夹命名"节点名_短ID"，与项目/快速笔记命名规范一致）
│   │       └── <节点名_短ID>/
│   │           ├── .nodeid      #     节点完整 ID 标记（改名/删除时定位文件夹）
│   │           ├── content.html #     节点富文本内容
│   │           ├── overlays/    #     覆盖层资源（manifest.json + 图片/视频/音频/Excel JSON）
│   │           └── sandbox/     #     代码模式沙盒（虚拟文件系统落盘的真实文件树）
│   └── <project-name>.astroknot #   单文件容器形态项目（ZIP：project.json + nodes/ + sandbox/ + overlays/）
├── quicknotes/                  # 快速笔记（清单 + 每条笔记一个子目录）
│   ├── quicknotes.json          #   笔记清单（[{ id, title, folder }]）
│   └── <笔记名_qnote_短ID>/     #   每条笔记一个文件夹（新建自动编号：快速笔记1、快速笔记2...）
│       ├── content.html         #     笔记富文本内容
│       ├── drawdata.json        #     绘图/标注数据
│       ├── overlays/            #     覆盖层资源（manifest.json + 媒体文件）
│       ├── mode.json            #     模式标记（text / code）
│       ├── filesystem.json      #     代码模式虚拟文件系统
│       └── sandbox_history.json #     沙盒操作历史
├── apps/                        # 全局应用库（GitHub 克隆的应用）
│   ├── index.json               #   应用清单
│   └── <app-id>/                #   每个应用一个子目录
│       ├── meta.json            #     应用元数据
│       └── sandbox/             #     应用文件
├── download/                    # 下载文件（内置浏览器下载目录）
└── trash/                       # 回收站（已删除项目，可恢复）
    └── <project-name>/          #   每个已删除项目一个子目录（结构与 projects/ 一致）
        ├── .trash-meta.json     #     删除时间、来源等元数据
        ├── project.json         #     项目配置
        ├── project.md           #     项目描述
        └── nodes/               #     节点数据（content.html / overlays/ / sandbox/）
```

### 项目文件双形态（`.astroknot`）

AstroKnot 同时支持两种项目容器，由主进程 `project-association.js` / `project-archive.js` 统一识别：

| | 文件夹形态 | 单文件形态（`.astroknot` ZIP） |
|---|---|---|
| 位置 | 项目目录 `projects/<项目名>/` | 任意位置（桌面、U 盘、聊天文件…）或直接放进项目目录 |
| 识别方式 | 目录内含 `project.json`；内部 `<项目名>.astroknot` 为 JSON 入口指针（`{` 开头） | 文件头为 ZIP 魔数（`PK` 开头），内部结构固定为 `project.json` + `nodes/` + `sandbox/` + `overlays/` |
| 打开方式 | 右键文件夹「用 AstroKnot 打开」/ 文件夹「打开方式 → AstroKnot」/ 双击内部指针进入文件夹 | 双击文件（文件关联注册为 AstroKnot）或菜单 📂「加载网络」文件框；已运行时转发到已打开窗口 |
| 编辑与保存 | 直接读写项目文件夹（原地保存） | 解包到 `system/workspace/<名>_<hash>/` 编辑，保存时原子回写原 `.astroknot` 并刷新来源标记；原文件被替换时按新文件重新解包 |
| 资源管理器外观 | `desktop.ini` 自定义文件夹图标为 `icon.ico` | 文件图标为 `assets/astroknot-file.ico`（右下角带文件徽标） |

系统关联全部写入 HKCU（无需管理员权限）：`.astroknot` 文件关联（`AstroKnot.Project`，双击由 VBS 脚本打开所在项目文件夹或启动 AstroKnot 打开容器）、`Directory\shell\AstroKnotOpen`（文件夹右键）、`Applications\AstroKnot.exe` 与 `Directory\OpenWithList`（文件夹「打开方式」）。

### 系统级键值存储（system/storage/）

所有应用自有 localStorage 设置（UI 主题、编辑器配置、日历、浏览器、项目数据、新手引导等 36 个 key）通过 `modules/systemStorage.js` 直接持久化到 `AstroKnot-Data/system/storage/*.json`，彻底放弃浏览器 localStorage：

- **文件布局**：每个 key 对应一个 `{base64url(key)}.json` 文件，内容为 `{ key, value, updatedAt }`
- **启动时**：`SystemStorage.install()` 接管 `Storage.prototype`，应用 key 的 `getItem/setItem/removeItem` 直接走文件读写
- **运行时**：每次写入都是同步原子写入（temp + rename），无需防抖
- **退出时**：无需额外 flush，数据已实时落盘
- **白名单过滤**：仅接管应用自有 key（`astroknot*`、`knowledge_graph*`、`ai*`、`richEditor*`、`calendar*` 等），第三方库 key（TinyMCE/Monaco）保留在原生 localStorage
- **数据迁移**：首次启动时自动读取旧的 `system/preferences.json`，将其中的应用 key 迁移到 `system/storage/`，迁移完成后旧文件不再使用
- **Web 降级**：非 Electron 环境自动降级为原生 localStorage

## 部署版本

AstroKnot 提供桌面版：

### 桌面版（推荐）

- **路径**：项目根目录（`main.js`, `index.html`, `AstroKnot.js`）
- **启动**：`npm start` 或直接运行打包后的 `.exe`
- **特性**：完整功能，包括文件系统访问、本地存储、全屏模式、无边框窗口

## License

MIT