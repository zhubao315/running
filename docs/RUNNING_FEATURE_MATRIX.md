# ACTIVE RUNNING 3.0 功能矩阵

> 生成：2026-12-07 · 依据：四路并行审计（前端 / 数据管线 / 上游对照 / 数据质量），基线 commit `dcddc34a`。
> 上游 3.0 = 独立仓库 [`yihong0618/run`](https://github.com/yihong0618/run)（**不是** running_page 的新版本，与本站无 merge-base，整体合入≈重写）。上游克隆快照：HEAD 6cde00e（2026-12-06）。
>
> 整合建议枚举：**保留**（不动）/ **改进**（本站实现上完善）/ **借鉴移植**（按本站 CSS Modules + 分片数据层重写，不搬上游代码）/ **不移值**。
>
> ⚠️ 前提事实：本地 `SiteHero`、`LocationStat/*`、`YearsStat`、`YearStat`、`Stat`、`SVGStat`、`LightsControl` 为无入口引用的孤儿代码岛（详见 `RUNNING_3_AUDIT.md §8`），本矩阵评估「现有实现」时一律剔除。

## 一、上游 3.0 十模块对照

| 功能 | 现有实现 | 上游实现 | 当前差距 | 整合建议 | 优先级 |
|---|---|---|---|---|---|
| StatsCards（统计卡） | `RunningDashboard/CoreMetrics.tsx:19-52` 四 KPI 卡 + 心率覆盖注记；口径诚实（缺值「—」） | `StatsCards.tsx`（649 行）：年/月/周三进度卡 + **goals 目标体系**（config.yml）+ vs 同期 + streak 卡 | 无目标体系、无同比环比 | 改进：保留现有 KPI 卡，**新增 goals 配置 + 进度条**（配置落 `site-metadata.ts`），统计走统一引擎 | P1 |
| ContributionHeatmap（贡献热力图） | 近似：`RunCalendar.tsx:70-194` 单年 12 月网格 + `calendarLevel` 6 级色阶 | `ContributionHeatmap.tsx`（944 行）：GitHub 式日格、多年窗口（≤10 年/'all' 同屏）、类型色板、PNG 导出 | 无 GitHub 式年度/多年总览、无导出 | 借鉴移植：新组件 `CareerHeatmap`，数据用 `buildDayMap`，先做单年+滚动多年，PNG 导出随附 | P1 |
| ActivityLog（活动日志） | `RunTable/index.tsx:46-104` 多列排序 + 渐进加载（桌面 80/移动 24）+ 键盘可达 | `ActivityLog.tsx`（271 行）：分页 + 年份 pill + 距离筛选 chips（≥10/20/40km） | 距离快捷筛选缺失 | 改进：RunTable 加距离筛选 chips（quickFilter 同步入 URL）；分页模式不移值 | P2 |
| ProfileCard（档案卡） | `RunningDashboard/Profile.tsx:32-56` 身份 + 跨度/最近/足迹（国/省/市） | `ProfileCard.tsx`（242 行）：头像 + 总里程大字 + 国家/省数 + 三栏总数 | 仅缺头像（可选） | 保留；可选在 Profile 加头像位（site-metadata 已有 name，头像需新配置项） | P3 |
| RouteMap（轨迹地图） | `RunMap/index.tsx` maplibre + 主题底图 + 省市面 + 年份切换 + lazy + **按年 tracks 分片按需 fetch**（`utils/tracks.ts`） | `RouteMap.tsx` IO 懒加载 + mapbox-gl 直绘 + 无 token 降级 CARTO + WeakMap 缓存 | 无实质差距；本地架构更优（无 token 依赖、分片） | 保留；仅借鉴其 reduced-motion fitBounds 与「进视口才加载」的 IO 细节（本地已是 lazy 路由级） | — |
| PersonalBest（PB） | `JourneyStats/index.tsx:117-191` PB/PR 引擎：5K/10K/半马/全马按平均速度**外推**，异常过滤（speed<6km/h 且 >2h） | `PersonalBest.tsx`（120 行）：距离窗口法（马拉松取 41–44km 实际用时）+ GPS 漂移过滤（配速 3–8min/km、polyline 存在） | 本地用估算而非实际窗口；无漂移过滤；**「最大爬升」占位「—」与已有 `climb_terrain`(1768 条) 矛盾**（JourneyStats:436-448） | 改进：PB 引擎下沉 statistics 层，增加距离窗口实际纪录 + 漂移过滤 + `climb_terrain` 回填爬升纪录 | P1 |
| CalendarWidget（日历） | `RunCalendar.tsx` 年 12 月网格 + 年/月/日三级下钻 + URL 深链 + `DayDetail.tsx` 当日汇总/心率/健康站联动 | `CalendarWidget.tsx`（194 行）：单月历 + 选中活动自动翻月 + 当日列表 | 本地功能全面占优；仅缺「选中自动切月」一行交互 | 保留 + 补自动切月 | P2 |
| ChinaMap（中国地图） | **无等价物**：省市计数在 `Profile`/`JourneyStats` 城市榜，无省级空间视图 | `ChinaMap.tsx`（251 行）：纯 SVG 省 choropleth + 懒加载省界 GeoJSON + 点击省联动路线过滤 | **省级空间视图完全缺失** | 借鉴移植：SVG choropleth（接本地 `location_resolved`/`locationForRun` 省解析；上游 geojson 资产 304KB 级需懒加载，勿重复现有 utils 静态 import 的首屏错误） | P1 |
| SummaryPage（周期汇总） | `TrainingAnalysis.tsx`：近 12 周/12 月/历年跑量 + 频率 + **心率 5 区间** + 强度比例 + 连续天数 | `SummaryPage.tsx`（349 行）：life/year/month/week/day 钻取卡 + recharts 柱图 | 上游多任意周期钻取；本地多心率区间/强度（上游没有）；上游引入 recharts 依赖 | 不移值；钻取思路在 Phase 2 用统一引擎低成本覆盖（DayDetail 已近似 day 级） | P3 |
| TracksPage（轨迹墙） | **无等价物**：地图聚合显示轨迹，无缩略墙/聚类/导出 | `TracksPage.tsx`（728 行）：SVG 缩略图墙 + Web Worker 起终点聚类 + 整墙 PNG 导出 | 完整缺失 | 借鉴移植（第二期）：缩略墙数据源改走本地按年 tracks 分片；聚类 Worker 与导出后置 | P2 |

## 二、本地独有 / 体系能力（上游没有，坚定保留）

| 功能 | 实现 | 评价 |
|---|---|---|
| 3D 地形场景 | `TerrainCard` + `src/vert/`（three + @geekplux/vert，lazy + WebGL 失败降级 2D SVG 剖面）；预烘 1768 组 `public/scenes/`（**真脱敏**：本地投影米制，无绝对坐标） | 上游完全落后；本站王牌，保留 |
| COROS 官方 MCP 同步 + 共享配额租约 | `run_page/coros_mcp_sync.py` + `scripts/quota_lease.py`（三站 reserve/reconcile，fail-open） | 比上游直连私有 API 更正规，保留 |
| 构建期分片 + 双端对账 | `plugins/splitActivities.ts`（polyline 剥离按年分片）+ `build-data-shards.mjs`（reconciled 门禁）+ `verify-shards` | 首屏 18.7MB→615KB 的关键，保留 |
| 深链与跨站联动 | `urlState.ts`（?date/?year/?run_id 校验 + replaceState）+ DayDetail→健康站当日深链 | 上游无深链，保留并补全（quickFilter/metric 入 URL） |
| 品牌与质量门禁 | brand-tokens 三层 CSS + Brand Guard sha256 + verify-dist 跨站文案回归 + smoke-theme | 保留 |
| 心率区间/强度分析 | `TrainingAnalysis.tsx:209-292`（上游完全没有） | 保留，但阈值须下沉 statistics 层 |
| 诚实数据口径 | 缺值「—」不补 0、爬升覆盖率披露、徒步重复跨数据集剔除、完整性 fail-fast 门禁 | 核心资产，写入指标字典约束后续所有开发 |

## 三、明确不移值清单

| 项 | 理由 |
|---|---|
| 上游整体 UI / Tailwind v4 体系 | 与 CSS Modules + brand-tokens 体系冲突；品牌红线（DESIGN.md 钉死视觉世界） |
| recharts | 本地手写 SVG/CSS 图表已覆盖需求且零依赖 |
| mapbox-gl（含降级 CARTO 方案） | 本地 maplibre 无 token 方案更优；换图=倒退 |
| 上游 i18n zh/en | 深度中文内容，双语成本高收益低 |
| 上游运行时 fetch 单文件数据加载 | 本地分片方案性能远优，回退是倒退 |
| 上游 20+ 平台同步器 | 已单源深做（旧适配器已删，commit a33d4612） |
| 上游 `elevation_gain` 字段语义 | 本地爬升权威是 `climb_terrain`（3D 烘焙），设备字段全空；移植组件一律映射到本地字段 |

## 四、需要新增的独立模块（详见 ROADMAP）

1. `src/stats/`（Running Statistics Engine）—— 统计与 UI 彻底解耦的落点（现 `runningStats.ts` 扩展或拆分命名空间）。
2. `src/components/CareerHeatmap/` —— 多年贡献热力图。
3. `src/components/ProvinceMap/` —— 省级 choropleth（懒加载省界数据）。
4. `src/config/goals.ts`（或 site-metadata 扩展）—— 目标体系单一配置源。
5. （二期）`src/components/TrackWall/` + `src/workers/clusterTracks.worker.ts` —— 轨迹墙。
6. （二期）`src/utils/exportCard.ts` —— PNG 导出（html-to-image，唯一新增依赖候选）。
