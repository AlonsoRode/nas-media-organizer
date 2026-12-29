<div align="center">

# 🎬 nas-media-organizer

**面向本地 / NAS（含 PT 保种硬链接）与 115 / 百度 / 夸克三网盘的 TMDB 影视墙自动化整理与外挂字幕对齐工具**

[![Node.js](https://img.shields.io/badge/Node.js-%3E%3D22.0.0-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![Dependencies](https://img.shields.io/badge/Dependencies-Zero-0ea5e9)](#环境要求)
[![Storage](https://img.shields.io/badge/Storage-Local%20%7C%20NAS%20%7C%20115%20%7C%20Baidu%20%7C%20Quark-6366f1)](#核心功能)
[![NAS](https://img.shields.io/badge/NAS-绿联%20%7C%20飞牛fnOS%20%7C%20极空间%20%7C%20Infuse-10b981)](#核心功能)
[![Tests](https://img.shields.io/badge/Tests-26%20Passing-22c55e)](#运行测试)

*自动解决复杂番剧拆分季重组、SP / OVA 特别篇错位、多层嵌套字幕解压对齐与广告文件清理，同时原生支持作为 AI Agent Skill 使用。*

</div>

---

## ✨ 整理前后一眼对比

```text
❌ 整理前（影视墙错乱、特别篇错位、字幕加载失败）
待整理目录/
├── 第一季_BDrip_1080P/
│   ├── [某字幕组][片名][01][1080P][x265].mkv
│   ├── 更多资源请访问某网站防走失.jpg          <-- 广告垃圾干扰刮削
│   └── 必看解压说明.txt
├── 第二季 Part 1 / Part 2 / Part 3/           <-- 拆分季常被误识别为多部剧
├── SP特典与OVA合集/
│   └── SP01 番外特别篇.mkv                     <-- SP01 != S00E01，极易刮歪
└── 外挂字幕/第一季/简体/ASS/ + 字幕包.zip       <-- 藏在多层文件夹与压缩包中

✅ 整理后（绿联 / 飞牛 fnOS / 极空间 / Infuse 秒出精美海报墙）
片名（年份）/
├── Season 01/
│   ├── 片名.年份.S01E01.BDRip.1080P.x265.mkv
│   └── 片名.年份.S01E01.BDRip.1080P.x265.ass   <-- 自动提取解压并严格同名对齐
├── Season 02/                                  <-- 拆分季按 TMDB 自动合并偏移
│   └── 片名.年份.S02E01..E36...mkv
└── Specials/                                   <-- 结合 TMDB 标题与剧情简介精准归位
    └── 片名.年份.S00E01..S00E03...mkv
```

---

## 🚀 核心功能

- 💾 **本地 / NAS 零依赖极速整理（`--drive local`）**
  - 原生 Node.js 文件系统操作，无需启动浏览器，直接支持 Windows 本地盘、SMB 网络映射盘（`Z:\...` / `\\ip\share\...`）、macOS `/Volumes/...` 与 NAS 本机 / Docker 卷路径。
- 🔗 **PT 保种硬链接模式（`--local-mode hardlink --output <目标库>`）**
  - 源做种目录 **100% 只读不动**，在目标媒体库以零额外磁盘空间占用生成标准 `Season 01 / Specials` 目录结构，彻底告别断种与红种烦恼。
- ☁️ **三大网盘免导 Cookie 安全操作（`115` / `baidu` / `quark`）**
  - 基于 Chrome DevTools Protocol（CDP）在已登录标签页沙盒内原位执行，**绝不读取、导出、打印或落盘任何 Cookie / BDUSS / Token**。
- 🧩 **TMDB 复杂分季 / 拆分季自动重组**
  - 自动检索 TMDB 剧集与电影信息，识别本地多篇章与分割放送子目录（如 `Part 1 / Part 2`、多篇章目录），按官方季结构自动计算集号偏移并归位为 `Season 01`、`Season 02`、`Specials`。
- 🧠 **Season 0（SP / OVA / OAD）五层语义与剧情简介匹配**
  - 拒绝无脑 `SP01 -> S00E01` 盲改；自动拉取 TMDB Season 0 标题与剧情简介（支持 `zh-CN` / `en-US` 回退），综合小数话数、关键词、子类型与数量一致性门禁精准对齐；遇到无法确认的纯编号 SP 时自动拦截并输出官方简介对照表供核对（支持 `--sp-map` 手动锁定）。
- 📦 **多层嵌套字幕压缩包解压与同名对齐（`--match-subs`）**
  - 自动预检并解压 `.zip` / `.rar` / `.7z` 字幕包（支持本地解压与 115 云端双层嵌套拆包），穿透 8 层以上嵌套文件夹提取 `.ass` / `.srt` / `.ssa` / `.sup` / `.vtt` 字幕移至视频同层并严格同名。
- 🛡️ **多重防翻车安全护盾**
  - **Dry-Run 只读预览门禁**：未显式传入 `--execute` 时一律只读预览，零写入；
  - **广告垃圾安全清理（`--clean-ads`）**：精准识别推广图、引流文档与伪装广告小视频，移入网盘回收站或本地 `_RecycleBin_已清理广告/` 隔离目录，绝不物理硬删除；
  - **本地快照一键回滚（`--rollback`）**：每次正式执行前自动落盘回滚快照 JSON，随时一键还原。

---

## ⚙️ 环境要求

- 🟢 **Node.js >= 22.0.0**（原生内置 `parseArgs`、`fetch` 与 `WebSocket`，**零 `npm install` 第三方依赖**）
- 🌐 **网盘模式**：本机需安装 Google Chrome（本地 / NAS 模式完全不需要浏览器）
- 📂 **本地解压**：`.zip` 使用 Python 3 标准库 `zipfile`；`.rar` / `.7z` 建议本机安装 `7-Zip` / `Bandizip` / `unrar`

---

## ⚡ 快速开始

### 1️⃣ 本地 / NAS 目录整理（无需浏览器）

```powershell
# 第一步：Dry-Run 只读预览（不会修改任何文件）
node scripts/organizer.mjs --drive local --clean-ads --tmdb-query "剧名" --path "D:\Media\待整理目录"

# 第二步：确认预览无误后正式执行
node scripts/organizer.mjs --drive local --execute --clean-empty-dirs --clean-ads --rename-folder --tmdb-query "剧名" --path "D:\Media\待整理目录"
```

### 2️⃣ PT 保种硬链接模式（源目录 100% 只读不动）

```powershell
node scripts/organizer.mjs `
  --drive local `
  --local-mode hardlink `
  --output "D:\MediaLibrary" `
  --execute `
  --tmdb-query "剧名" `
  --path "D:\Downloads\做种原目录"
```

### 3️⃣ 网盘云端整理（115 / 百度 / 夸克）

```powershell
# 首次运行自动拉起独立隔离配置的调试 Chrome，直接在浏览器完成扫码登录
node scripts/organizer.mjs --drive 115 --clean-ads --tmdb-query "剧名" --path "根目录/云下载/目标目录"
node scripts/organizer.mjs --drive baidu --tmdb-query "剧名" --path "/影视/剧集/目标目录"
node scripts/organizer.mjs --drive quark --tmdb-query "剧名" --path "全部文件/动漫/目标目录"

# 确认 Dry-Run 映射表无误后追加 --execute 执行
node scripts/organizer.mjs --drive 115 --execute --clean-empty-dirs --clean-ads --tmdb-url "<确认后的TMDB链接>" --cid "<目录CID>"
```

### 4️⃣ 独立外挂字幕解压与对齐（不改视频文件名）

```powershell
# 预览
node scripts/organizer.mjs --match-subs --path "D:\Media\目标目录"

# 执行并自底向上清理已腾空的多层字幕目录
node scripts/organizer.mjs --match-subs --execute --clean-empty-dirs --path "D:\Media\目标目录"
```

### 5️⃣ 电影整理（`--type movie`）

```powershell
node scripts/organizer.mjs --type movie --tmdb-query "流浪地球 2" --path "D:\Media\流浪地球2"
```

### 6️⃣ 目录核验与一键回滚

```powershell
# 核验整理后的最终标准季度目录结构
node scripts/verify-result.mjs --drive local --path "D:\Media\片名（年份）"

# 根据执行时生成的本地快照 JSON 一键回滚
node scripts/organizer.mjs --rollback "<快照JSON路径>"
```

---

## 📋 常用参数速查

| 参数 | 默认值 | 说明 |
| :--- | :---: | :--- |
| `--drive` | `auto` | 存储类型：`auto`（自动识别本地路径或已打开网盘标签页）、`local`、`115`、`baidu`、`quark` |
| `--local-mode` | `move` | 本地 / NAS 模式策略：`move` 原地整理 / `hardlink` 保种硬链接输出（需配合 `--output`） |
| `--output` | — | 硬链接保种输出的标准媒体库根目录 |
| `--tmdb-query` | — | 剧集或电影搜索词（支持带年份，如 `"凡人修仙传 2020"`） |
| `--tmdb-url` | — | 直接指定 TMDB 剧集季度页或电影详情页链接 |
| `--type` | `auto` | `tv` 或 `movie` |
| `--match-subs` | `false` | 独立外挂字幕解压、多层穿透提取与同名对齐模式 |
| `--dry-run` / `--execute` | Dry-Run | 默认只读预览；显式传入 `--execute` 才会执行写入 |
| `--sp-map` | `""` | 手动锁定特别篇映射，如 `--sp-map "SP01=S00E04,SP02=S00E09"` |
| `--clean-ads` | `false` | 将推广图片、引流文档与伪装广告视频安全移入回收站 |
| `--clean-empty-dirs` | `false` | 自底向上二次核验并清理已腾空的旧拆分 / 多层字幕目录 |
| `--rename-folder` | `false` | 同步将资源根目录规范命名为 `片名（年份）` |
| `--rollback` | — | 指定快照 JSON 路径一键回滚 |

---

## 🧪 运行测试

```powershell
cd scripts
npm test
```

---

## 🤖 作为 AI Agent Skill 使用

本仓库根目录包含标准 `SKILL.md` 说明文件，可将整个仓库目录直接放入支持 `SKILL.md` 的 AI Agent 客户端（如 Antigravity / Claude Code / Codex 等）的 Skills 目录中，通过自然语言直接驱动本地或网盘影视整理流程。

---

## 🔒 安全与合规声明

1. **隐私隔离**：浏览器调试配置（`chrome-profile`）与操作快照（`snapshots`）均隔离保存在操作系统本地缓存目录（Windows `%LOCALAPPDATA%\cloud-media-organizer`，macOS/Linux `~/.cache/cloud-media-organizer`），绝不写入项目目录，亦绝不导出或持久化任何账号凭证。
2. **合规声明**：本工具仅用于规范化整理用户个人已合法拥有的本地或网盘媒体文件，不提供、不包含、亦不分发任何受版权保护的影视资源。请遵守所在地法律法规与各平台服务条款。
