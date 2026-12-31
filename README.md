<div align="center">

<img src="assets/preview.png" alt="zhubao315的跑步生涯" width="100%" />

# zhubao315的跑步生涯

**用脚步丈量城市，也用数据记住每一次出发。**

[![COROS Sync](https://github.com/zhubao315/running/actions/workflows/coros_sync.yml/badge.svg)](https://github.com/zhubao315/running/actions/workflows/coros_sync.yml)
[![Site](https://img.shields.io/badge/site-live-e0ed5e?style=flat-square&logo=githubpages&logoColor=white)](https://zhubao315.github.io/running/)
[![Data](https://img.shields.io/badge/data-COROS%20MCP-e0ed5e?style=flat-square)](https://zhubao315.github.io/running/)
[![Last commit](https://img.shields.io/github/last-commit/zhubao315/running?style=flat-square)](https://github.com/zhubao315/running/commits)
[![License](https://img.shields.io/github/license/zhubao315/running?style=flat-square)](https://github.com/zhubao315/running/blob/main/LICENSE)
[![Release](https://img.shields.io/badge/release-v2.0.0-07111F?style=flat-square)](https://github.com/zhubao315/running/releases/tag/v2.0.0)

[🌐 在线站点](https://zhubao315.github.io/running/) · [📊 数据概览](#数据概览) · [🔄 自动同步](#自动同步) · [🛠 本地运行](#本地运行) · [🔗 相关站点](#相关站点)

</div>

<div align="center">

**ACTIVE** — 朱宝 · 运动与健康数字档案
**用数据记录每一次前进。**

[❤️ 健康 HEALTH](https://zhubao315.github.io/health/) · [🏃 跑步 RUNNING](https://zhubao315.github.io/running/) · [🚴 骑行 CYCLING](https://zhubao315.github.io/cycling/) · [🥾 徒步 HIKING](https://zhubao315.github.io/hiking/)

</div>

---

## 数据概览

<!-- STATS:START -->
| 记录 | 总里程 | 累计爬升 | 时间跨度 | 最近一次 |
|---:|---:|---:|---:|---|
| 2,054 次跑步 | 24,820 km | 126,452 m（1,774 条地形恢复） | 2015–2026 | 2026-12-25 |
<!-- STATS:END -->

> 每日 4 个槽位自动同步（UTC `0/6/12/18:10`，漂移由多槽位兜底；以页面数据徽章为准）；有新活动才重建页面并部署到 GitHub Pages。首页默认范围取当前日历年，跨年当天自动切换，不等待第一条新记录。
>
> 📄 系统级文档：[架构审计](docs/ACTIVE_SYSTEM_AUDIT.md) · [路线图](docs/ACTIVE_ROADMAP.md) · [隐私审计](docs/ACTIVE_PRIVACY_AUDIT.md) · [数据公开声明](docs/DATA_PUBLICATION.md)

## 站点亮点

- **个人档案 2.0**：紧凑身份区 + 一行元数据标签，首屏 KPI 更早可见（桌面档案 178px→107px，手机 443px→130px）
- 年度统计与生涯摘要由构建期生成，分项与统计引擎逐字段对账
- GitHub 风格日历热力图，按年切换
- 年度 / 总里程海报与圆环图
- 单次轨迹地图、配速与心率
- 3D 地形（已烘焙 700+ 条轨迹）
- 四个站点互相跳转（健康 / 跑步 / 骑行 / 徒步），共用同一套品牌与主题偏好

## 自动同步

```mermaid
flowchart LR
  A[COROS 手表] --> B[COROS MCP]
  B --> C[FIT 原始文件]
  C --> D[(data.db)]
  D --> E[activities.json]
  E --> F[Vite 构建]
  F --> G[GitHub Pages]
```

- **数据源**：COROS 官方 MCP（OAuth 2.0 + PKCE），不再依赖 Strava token
- **调度**：每天 4 个槽位（`0,6,12,18 UTC` 的 `:10`，另由 [`cycling` 的 Running Tick](https://github.com/zhubao315/cycling/blob/main/.github/workflows/running-tick.yml) 每日补发一次 dispatch）；增量窗口自动回补
- **fork Actions 停用处置**：本仓是 `yihong0618/running_page` 的 fork，GitHub 会在 fork 调度长期闲置时自动停用其 Actions（`permissions` API 仍返回 `enabled: true`，但 dispatch 返回 HTTP 422 `Actions has been disabled for this repository`）。根治：Settings → Danger Zone → **Leave fork network** 脱离 fork 网络；或先在 Actions 页点 **Re-enable workflows** 临时恢复
- **配额**：三个运动站共享 COROS 每日 50 个 FIT 下载额度，按[租约式账本](https://github.com/zhubao315/active-watch/blob/main/state/fit-quota.json)分配（默认每次 10，手动回填可加大）
- **工作流**：[`coros_sync.yml`](https://github.com/zhubao315/running/blob/main/.github/workflows/coros_sync.yml)
- **落盘**：同步结果直接提交回仓库，不依赖会过期的 Actions 缓存
- **构建**：同步 → SVG 海报 → README 数据表 → `pnpm build` → Pages

## 数据口径

只统计跑步；2013 年至今（Keep/Garmin/COROS 历史合并），2026-06 起由 COROS 自动同步。

- 轨迹来自 COROS FIT / Keep GPX 等原始文件，地图与 3D 地形均由原始点位生成
- Keep 历史数据于 2026-10-28 合并；后续由 COROS 自动增量同步
- 2026-10-28 清理了 4 条 Codoon 2024–2026 的重复/损坏记录（polyline 全为 `?`，且与同日 COROS 活动重复）
- 2026-10-28 清理了 80 条 Keep 重复记录与 <1km 碎片；22 条 Codoon 损坏轨迹已用原始 GPX 重建
- 3D 地形是预烘焙的；每次同步后自动为最近 7 天的新活动补烘焙（每次最多 30 个，无轨迹的活动跳过）
- 为控制构建体积，FIT 文件在解析后不全部入库；`data.db` 与 `activities.json` 是权威数据

## 本地运行

```bash
# 前端
pnpm install
PATH_PREFIX=/running pnpm dev
PATH_PREFIX=/running pnpm build

# 数据同步（需要 COROS 账号）
pip install -r requirements.txt
python run_page/coros_mcp_sync.py \
  --account "$COROS_ACCOUNT" \
  --password "$COROS_PASSWORD" \
  --sport running
```

可选参数：

- `--start-date 20260101`：指定补齐起点
- `--max-downloads N`：遵守 COROS 每日 50 个 FIT 上限；CI 中该数值由[共享配额账本](https://github.com/zhubao315/active-watch)自动分配，不再默认拉满 45
- `--min-distance-km 3`：过滤短距离活动（骑行站使用）

## 仓库结构

| 路径 | 说明 |
| --- | --- |
| `run_page/coros_mcp_sync.py` | COROS MCP 同步主脚本 |
| `run_page/gen_svg.py` | 热力图 / 海报生成 |
| `run_page/data.db` | SQLite 活动库 |
| `src/static/activities.json` | 前端数据 |
| `src/static/scenes.json` | 3D 场景索引 |
| `public/scenes/` | 预烘焙 3D 地形 |
| `.github/workflows/coros_sync.yml` | 每日同步 + 部署 |

## 品牌 ACTIVE

四个站点属于同一套品牌视觉系统：同一个 ACTIVE 标志、四套子品牌图标、同一套配色令牌、同一套字体与布局骨架、同一套响应式规则与主题偏好键。运动站各自保留专业表达（跑步的速度与节奏、骑行的机械与流线、徒步的地形与海拔），健康站保持独立的数据驾驶舱实现，不迁框架。

- 品牌规范：[BRAND_SYSTEM.md](BRAND_SYSTEM.md)
- 设计令牌：[src/styles/brand-tokens.css](src/styles/brand-tokens.css)
- 标志与图标：[public/brand/](public/brand/)（Navigation Icon 1.0 — Neo Sport Glyph 几何图标）
- 社交预览图：[public/brand/og-*.png](public/brand/)

## 相关站点

| 站点 | 内容 | 链接 |
| --- | --- | --- |
| 🏃 跑步 | 2015 至今的跑步记录 | <https://zhubao315.github.io/running/> |
| 🚴 骑行 | 2022 至今的骑行记录 | <https://zhubao315.github.io/cycling/> |
| 🥾 徒步 | 山野徒步与 3D 地形 | <https://zhubao315.github.io/hiking/> |
| ❤️ 健康 | 睡眠 / HRV / 心率 / 压力分析 | <https://zhubao315.github.io/health/> |

## 技术栈

[running_page](https://github.com/yihong0618/running_page) · React · Vite · Mapbox GL · Python · SQLite · COROS MCP · GitHub Pages

## License

MIT


## 版本

**ACTIVE 2.0.0**（tag `v2.0.0`，2026-11-18）—— 个人档案 2.0、品牌 3.0 与统一图标、数据水位 / 构建期分片、Impeccable / frontend-ui-engineering 复审修复、PR 质量门禁。详见 [CHANGELOG.md](CHANGELOG.md) 与 [Release](https://github.com/zhubao315/running/releases/tag/v2.0.0)。
