# nas-media-organizer

面向 **本地 / NAS 磁盘（Windows / macOS / SMB / Docker 卷，含 PT 保种硬链接模式）** 与 **115 网盘 / 百度网盘 / 夸克网盘** 的 TMDB 影视墙自动化整理与外挂字幕对齐工具（同时可作为 AI Agent Skill 使用）。

生成的标准目录与命名结构 100% 兼容 **绿联影视中心（UGREEN）**、**飞牛影视（fnOS）**、**极空间极影视（ZSpace）**、**Infuse**、**VidHub** 与 **Emby / Jellyfin / Plex**。

---

## 核心功能

- **多存储全覆盖（零第三方依赖）**
  - **本地 / NAS 模式（`--drive local`）**：原生 Node.js 文件系统操作，无需启动浏览器，直接支持 Windows 本地盘、SMB 网络映射盘（`Z:\...` / `\\ip\share\...`）、macOS `/Volumes/...` 与 NAS 本机路径。
  - **PT 保种硬链接模式（`--local-mode hardlink --output <目标库>`）**：源做种目录 100% 只读不动，在目标媒体库零额外磁盘空间占用生成标准 `Season 01 / Specials` 目录结构，不断种、不红种。
  - **三大网盘支持（`115` / `baidu` / `quark`）**：通过 Chrome DevTools Protocol（CDP）在已登录标签页沙盒内原位执行，**绝不读取、导出、打印或落盘任何 Cookie / Token**。
- **TMDB 复杂分季 / 拆分季重组**
  - 自动检索 TMDB 剧集/电影，识别本地拆分季、多篇章目录（如 `Part 1 / Part 2`、分割放送子目录、多篇章文件夹），按 TMDB 官方季结构自动合并偏移，标准化为 `Season 01`、`Season 02`、`Specials`。
- **Season 0（SP / OVA / OAD）五层语义与剧情简介匹配**
  - 拒绝无脑 `SP01 -> S00E01` 盲改；自动拉取 TMDB Season 0 标题与剧情简介（支持 `zh-CN` / `en-US` 回退），综合小数话数、关键词、子类型与数量一致性门禁精准对齐；遇到无法确认的纯编号 SP 时自动拦截并输出官方简介对照表供人工确认（支持 `--sp-map`）。
- **多层嵌套字幕解压与精准同名对齐（`--match-subs`）**
  - 自动预检并解压字幕压缩包（`.zip` / `.rar` / `.7z`，支持本地解压与 115 云端解压及双层嵌套拆包），穿透多层嵌套目录提取 `.ass` / `.srt` / `.ssa` / `.sup` / `.vtt` 字幕移至视频同层并严格对齐视频文件名。
- **多重安全护盾**
  - **强制 Dry-Run 预览门禁**：未显式传入 `--execute` 时一律只读预览，零写入；
  - **广告垃圾安全清理（`--clean-ads`）**：识别推广图、引流文档与伪装广告小视频，移入网盘回收站或本地 `_RecycleBin_已清理广告/` 隔离目录，绝不物理硬删除；
  - **本地快照一键回滚（`--rollback`）**：每次正式执行前自动生成本地快照 JSON，随时一键还原。

---

## 环境要求

- **Node.js >= 22.0.0**（使用内置 `node:util`、`fetch`、原生 WebSocket，零 `npm install` 依赖）
- 使用网盘模式时：本机需安装 **Google Chrome**（本地/NAS 模式完全不需要浏览器）
- 本地解压 `.zip` 依赖 Python 3 标准库 `zipfile`；解压 `.rar` / `.7z` 建议安装 `7-Zip` / `Bandizip` / `unrar`

---

## 快速开始

### 1. 本地 / NAS 目录整理（无需浏览器）

```powershell
# 第一步：Dry-Run 只读预览（不会修改任何文件）
node scripts/organizer.mjs --drive local --clean-ads --tmdb-query "剧名" --path "D:\Media\待整理目录"

# 第二步：确认预览无误后正式执行
node scripts/organizer.mjs --drive local --execute --clean-empty-dirs --clean-ads --rename-folder --tmdb-query "剧名" --path "D:\Media\待整理目录"
```

### 2. PT 保种硬链接模式（源目录 100% 只读不动）

```powershell
node scripts/organizer.mjs `
  --drive local `
  --local-mode hardlink `
  --output "D:\MediaLibrary" `
  --execute `
  --tmdb-query "剧名" `
  --path "D:\Downloads\做种原目录"
```

### 3. 网盘云端整理（115 / 百度 / 夸克）

```powershell
# 首次运行自动拉起隔离配置目录的调试 Chrome，直接在浏览器完成扫码登录
node scripts/organizer.mjs --drive 115 --clean-ads --tmdb-query "剧名" --path "根目录/云下载/目标目录"
node scripts/organizer.mjs --drive baidu --tmdb-query "剧名" --path "/影视/剧集/目标目录"
node scripts/organizer.mjs --drive quark --tmdb-query "剧名" --path "全部文件/动漫/目标目录"

# 确认 Dry-Run 映射表无误后追加 --execute 执行
node scripts/organizer.mjs --drive 115 --execute --clean-empty-dirs --clean-ads --tmdb-url "<确认后的TMDB链接>" --cid "<目录CID>"
```

### 4. 独立外挂字幕解压与对齐（不改视频文件名）

```powershell
# 预览
node scripts/organizer.mjs --match-subs --path "D:\Media\目标目录"

# 执行并清理已腾空的多层字幕文件夹
node scripts/organizer.mjs --match-subs --execute --clean-empty-dirs --path "D:\Media\目标目录"
```

### 5. 电影整理（`--type movie`）

```powershell
node scripts/organizer.mjs --type movie --tmdb-query "流浪地球 2" --path "D:\Media\流浪地球2"
```

### 6. 一键回滚与结果核验

```powershell
# 核验整理后的最终季度目录结构
node scripts/verify-result.mjs --drive local --path "D:\Media\片名（年份）"

# 根据执行时生成的本地快照 JSON 一键回滚
node scripts/organizer.mjs --rollback "<快照JSON路径>"
```

---

## 常用参数速查

| 参数 | 默认值 | 说明 |
| :--- | :--- | :--- |
| `--drive` | `auto` | 存储类型：`auto`（自动识别本地路径或已打开网盘标签页）、`local`、`115`、`baidu`、`quark` |
| `--local-mode` | `move` | 本地/NAS 模式策略：`move` 原地整理 / `hardlink` 保种硬链接输出（需配合 `--output`） |
| `--output` | — | 硬链接保种输出的标准媒体库根目录 |
| `--tmdb-query` | — | 剧集或电影搜索词（支持带年份，如 `"凡人修仙传 2020"`） |
| `--tmdb-url` | — | 直接指定 TMDB 剧集季度页或电影详情页链接 |
| `--type` | `auto` | `tv` 或 `movie` |
| `--match-subs` | `false` | 独立外挂字幕解压、多层穿透提取与同名对齐模式 |
| `--dry-run` / `--execute` | Dry-Run | 默认只读预览；显式传入 `--execute` 才会执行写入 |
| `--sp-map` | `""` | 手动指定特别篇映射，如 `--sp-map "SP01=S00E04,SP02=S00E09"` |
| `--clean-ads` | `false` | 将推广图片、引流文档与伪装广告视频安全移入回收站 |
| `--clean-empty-dirs` | `false` | 自底向上二次核验并清理已腾空的旧拆分/多层字幕目录 |
| `--rename-folder` | `false` | 同步将资源根目录规范命名为 `片名（年份）` |
| `--rollback` | — | 指定快照 JSON 路径一键回滚 |

---

## 运行测试

```powershell
cd scripts
npm test
```

---

## 作为 AI Agent Skill 使用

本仓库根目录包含标准 `SKILL.md` 说明文件，可将整个仓库目录放入你的 AI Agent Skills 目录（如 Antigravity / Claude Code / Codex 等支持 `SKILL.md` 的客户端），通过自然语言直接调用本地或网盘影视整理流程。

---

## 安全与合规声明

1. **隐私隔离**：浏览器调试配置（`chrome-profile`）与操作快照（`snapshots`）均隔离保存在操作系统本地缓存目录（Windows `%LOCALAPPDATA%\cloud-media-organizer`，macOS/Linux `~/.cache/cloud-media-organizer`），绝不写入项目目录，且绝不导出或持久化任何账号凭证。
2. **合规声明**：本工具仅用于规范化整理用户个人已合法拥有的本地或网盘媒体文件，不提供、不包含、亦不分发任何受版权保护的影视资源。请遵守所在地法律法规与各平台服务条款。
