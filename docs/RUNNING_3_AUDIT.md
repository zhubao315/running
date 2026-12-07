# ACTIVE RUNNING 3.0 审计报告

> 审计日期：2026-12-07 · 基线：`main @ dcddc34a`（zhubao315/running）· 线上：https://zhubao315.github.io/running/
> 方法：四路并行只读审计（前端组件 / 数据管线与 CI·CD / 上游 3.0 对照 / 数据质量+隐私+性能），全部结论有文件:行号或复算脚本证据。
> 姊妹文档：`RUNNING_FEATURE_MATRIX.md`（功能矩阵）、`RUNNING_METRIC_DICTIONARY.md`（指标字典）、`RUNNING_3_ROADMAP.md`（升级任务书）。

## 1. 总结论

1. **底盘远比想象的好**。COROS MCP 官方同步、共享配额租约、数据入 git、完整性 fail-fast 门禁、构建分片双端对账、3D 地形脱敏场景、品牌 sha256 守卫——这套治理在 2026-11 治理轮后运转正常，**3.0 升级不需要动任何一条主干**。
2. **上游「Running Page 3.0」是独立仓库 `yihong0618/run`**，与本站 fork 无 merge-base；样式（Tailwind v4 vs CSS Modules）、路由（pushState vs react-router）、地图（mapbox vs maplibre）、数据加载（单文件 fetch vs 构建期分片）四个维度全不兼容。**整体合入 ≈ 重写，明确否决**；按功能矩阵 cherry-pick 借鉴是唯一正确路径。
3. 本站在 3D 地形、深链、分片性能、心率分析、数据口径诚实性上**反超上游**；真正缺的能力集中在：**目标体系（goals）、多年贡献热力图、省级空间视图、轨迹墙、PB 实际纪录（漂移过滤）、PNG 导出**。
4. **最大的技术债不是缺功能，而是统计口径双轨**：`runningStats.ts` 自称 single source of truth，但 `JourneyStats`（601 行）与 `TrainingAnalysis`（490 行）各自养着第二套内联统计；格式化函数两套并存。**统计不收敛，3.0 每加一个功能就多一份口径漂移风险。**
5. **两处必须处理的对外矛盾**（P0 级）：① `DATA_PUBLICATION.md` 声称「住址没有」，实测 `location_country` 是街道级+邮编反地理编码、常驻起跑地址约 438 次（21%）重复——声明与数据打架；② `.gitignore` 注释称原始文件留在本地，实际 41 个 FIT（8.8MB）仍被 git 跟踪公开。
6. 数据质量本身**非常干净**：JSON 2048 = DB 2048，0 重复、0 时间倒退、0 断档、0 超距、0 超快配速；缺陷全部是已登记的遗留项（§5）。

## 2. 当前系统架构

### 2.1 全景

```
COROS 手表
  │ OAuth2+PKCE（coros_mcp_sync.py；token 0600 缓存）
  ▼
COROS MCP 网关 mcpcn.coros.com ── querySportRecords(sportType 100–103)
  │                                 queryActivityFitFileDownloadUrls
  ▼ FIT 只在 runner 临时区（50 次/天账号配额，三站共享租约 quota_lease.py）
run_page/data.db (SQLite 2048 行, git 提交)
  │ Generator 导出 + tidy + dedupe
  ▼
src/static/activities.json (4.5MB, git 提交)
  │ 同步后工作流链：徒步重复剔除 → SVG → 3D bake → 爬升回填 → run_id 修复
  │ → parquet → README → GPS 漂移修复 → 地点反查 → 完整性门禁 → 水印 → commit main
  ▼
vite build（plugins/splitActivities：polyline 剥离→按年 tracks 分片）
  + build-data-shards（数据公开件 + 对账门禁）
  ▼
GitHub Pages /running/（verify-dist / verify-shards / smoke-theme 三道实检后发布）
```

触发：每日 cron（fork 的 schedule 被 GitHub 静默禁用，2026-11-27 起由姊妹仓 cycling 的 `running-tick.yml` 每天 18:05 UTC 跨仓 dispatch 续命）；push 事件被 gate 挡掉不碰 COROS；手动 `workflow_dispatch` 可加大回填预算。

### 2.2 前端（React 19.3 + Vite 4.5 + TS 5.9）

- **单路由 SPA**：`main.tsx` 仅 `/` 与 404；463 行的 `pages/index.tsx` 是总装配，持有全部选择 state（年/月/日/指标/runId/快筛），props 下发，无全局 store；URL 深链经 `urlState.ts` 校验读写（quickFilter/metric 尚未入 URL）。
- **数据加载是混合模式**（不是简单全量 import）：构建期 `splitActivities` 把 activities.json 替换为无 polyline 元数据虚拟模块（产物 ~748KB raw / 109KB gzip，modulepreload）；GPS 按年 `data/tracks/*.json` 运行时 fetch（`utils/tracks.ts` 带缓存/订阅）；`public/data/*` 分片是**对外数据公开件，页面不消费**。
- **懒加载到位**：地图 lazy + maplibre 剔出 eager vendors；3D TerrainCard lazy + ErrorBoundary + 无 WebGL 降级 SVG 剖面；实测首屏 eager JS ≈ **395KB gzip**（较 11-23 基线 −37%），3D 首屏请求 0。
- **主题**：三层 CSS（index→theme→brand-tokens），`data-theme` 暗色默认，index.html 首帧前写主题防闪，跨站共享 localStorage 键；图表全部手写 SVG/CSS（无 recharts）。
- 用户清单的 16 个组件**全部存在**且在渲染路径（YearStat/YearsStat 存在但属孤儿链，见 §8）。

### 2.3 质量门禁

`pnpm ci` = lint + typecheck + **8 例单测（仅覆盖 runningStats）** + build + verify-dist（SPA 壳/asset 存在/跨站文案回归/徒步重复混发检测）；deploy 链另有 verify-shards 与 Playwright smoke-theme。E2E 与组件渲染测试仍缺。

## 3. 当前优势（3.0 必须保留的资产）

1. **3D 地形体系**：1768 组预烘场景（VSCN 二进制，**真脱敏**——bake 不存坐标/瓦片，字节扫描≈噪声）+ WebGL 降级 + 按 hash 缓存加载。上游完全没有。
2. **同步治理**：官方 MCP + 配额租约（fail-open）+ processed 清单 + 增量窗口自愈 + 徒步重复跨数据集剔除（start±180s+距离 2%）+ JSON↔DB 完整性 fail-fast。
3. **性能工程**：分片+对账+懒加载三连，首屏 615KB→395KB gzip；数据公开件与页面数据分层。
4. **口径诚实文化**：缺值「—」、覆盖率披露（心率 30.8%、爬升 86.3%）、修复脚本 `--execute` 才动手、白名单式 GPS 手术。
5. **品牌与无障碍工程**：brand-tokens 单一事实源 + Brand Guard；aria-pressed/aria-sort/aria-live/键盘行选中/reduced-motion 普遍到位（缺陷清单见 §8）。
6. **深链与跨站联动**：?date/?year/?run_id 深链 + 健康站当日联动——上游无此概念。

## 4. 功能缺口（相对上游 3.0 与「Personal Running Intelligence」目标）

详见 `RUNNING_FEATURE_MATRIX.md`。浓缩：

- **缺失**：goals 目标进度体系、GitHub 式多年贡献热力图、省级中国地图 choropleth、轨迹墙（缩略+聚类+导出）、PNG 卡片导出、距离筛选 chips、PB 距离窗口实际纪录 + GPS 漂移过滤、爬升纪录卡（数据已有、UI 占位「—」自相矛盾）。
- **落后但不该向上游对齐的**：无（本站全维度占优或持平）。
- **自身体系缺口**：统计引擎双轨未收敛（最大）、quickFilter/metric 不入 URL、测试仅 8 例、E2E 缺失、性能基线未按自订规则复测。

## 5. 数据质量风险

数据本体干净（0 重复/倒退/断档/超距/超快；2048=2048 对账通过；最近记录 2026-12-06，链路健康）。风险在管线约定：

| # | 风险 | 级 | 说明与对策 |
|---|---|---|---|
| R1 | 数据唯一副本 = 本仓 git；`pnpm data:clean` 一把梭删 db+FIT+JSON；历史 FIT 已不可重下 | 中 | 增加异地镜像（如私有备份仓每周同步 db/JSON）；data:clean 加确认 |
| R5 | FIT「下载成功但解析失败被跳过」仍标记 processed → 记录静默缺失；完整性门禁只比 JSON↔DB，**看不见 COROS 列表 vs DB 缺口** | 中 | 同步末尾加「todo 全部入库」核对，未入库 id 不进 processed |
| R3 | run_id >2⁵³ 精度脆弱约定（文件精确/浏览器舍入/scenes 舍入键三态并存）；**工作流步骤顺序一旦把 repair 挪后，污染会直接提交** | 中 | 长期：activities.json 内字符串化 run_id（牵动全链，单独立项）；短期：在 workflow 注释+测试锁死步骤顺序 |
| R4 | 同步游标文件在 gitignore 目录，跨 run 丢失；大回填连续触 cap 时最旧积压进不了窗口 | 低 | 游标挪出 gitignore 目录或写入 watermark |
| R2 | 配额租约非互斥，理论短时超订 50/天 | 低 | COROS 硬拒兜底，维持现状 |
| R6 | 定时链路依赖 cycling running-tick 补丁 + hiking 数据集可达 + active-watch 账本 | 低-中 | active-watch 巡检已按 watermark 报警；给 running-tick 本身加失败告警 |
| R7 | 仓库膨胀：activities.json 4.5MB + db 4.4MB + parquet 2.9MB + scenes 45MB 线性进 git | 低 | LFS/拆包属历史重写，需单独批准；先停止增长（FIT `git rm --cached`） |
| R8 | 遗留时间戳混杂（568 条 `+00:00`、106 条 UTC==local） | 低 | 已写入指标字典 §0 作为强制容错约定 |
| R9 | 周一 `bake:scenes --prune` 会在 JSON 被写坏时放大成大面积 3D 丢失 | 低 | bake job 前加最小记录数守卫（如 < 上次 90% 即拒绝 prune） |

## 6. 隐私风险

| 级 | 发现 | 证据 | 处置建议 |
|---|---|---|---|
| 🔴 | **对外声明与数据矛盾**：DATA_PUBLICATION.md §2 称「住址…页面与数据集中均没有」，实测 `location_country` 1746 条为**街道级+邮编**反地理编码（97% 含邮编），常驻起跑地址（东城区仓南胡同系）约 438 次（21%），大兴两地址 401 次 | dq.out | 二选一：字段降粒度到区/市（改同步器输出+一次性治理已治理历史，需批准）或**改声明**为「含街道级起跑地」。推荐降粒度：与既有「数据公开但脱敏」策略一致 |
| 🟠 | 地图默认视图暴露到街区：`PRIVACY_MODE=false` + 单跑 fitBounds 无 maxZoom（约 z12–13）+ 多跑钳 11.5 + 起终点精确 Marker；文档列出的「起终点模糊」缓解**未实施** | utils.ts:338-371、const.ts:34 | 展示副本做 50–100m 起终点抖动/裁剪，或全站 fitBounds 加 maxZoom≈10；属代码级低成本改动 |
| 🟠 | 41 个 FIT（8.8MB，含设备名 COROS PACE 4）与 data.db/parquet 公开可 clone，且 **`.gitignore` 注释与此相反**；ACTIVE_PRIVACY_AUDIT 表格漏记 running 自身 db | git ls-files | `git rm --cached FIT_OUT/*.fit`（保留本地）+ 修订两份文档；db/parquet 保留公开但必须入表格 |
| 🟠 | Mapbox token 硬编码的是**上游作者 yihong0618 的默认公共 token**（当前无引用但仍在仓库）；PostHog token 为公共 write-only，合规 | const.ts:6 | 随孤儿清理直接删除该常量（本站根本不用 mapbox） |
| 🟡 | 作息规律可推断：71.5% 出发在 12 点前，6 点/11 点双峰 + 按日日历，与地址聚集叠加 | dq.out | 已在 DATA_PUBLICATION 知情接受，维持 |
| 🟢 | scenes 3D 场景真脱敏（无坐标）；埋点 SDK 采集面/清洗链/域名守卫/DNT 与声明完全一致，零密钥泄露复核成立 | bake.js、zhubao-analytics.js | 维持 |

## 7. 性能现状与风险

**现状**（详见 PERF_BASELINE.md 与数据质量审计）：首屏 eager JS ≈395KB gzip（−37% vs 11-23 基线）、LCP 基线 1.1–2.0s、CLS≈0、INP≤22ms、地图/3D 全部懒加载、3D 首屏 0 请求。

风险与欠账：
1. **world GeoJSON（304KB）+ china_provinces（3252 行）经 `utils.ts` 静态 import 落入 eager vendors chunk**——每次首屏都下载全国底图，与懒地图意图相悖，是**当前最大的单项可摘除项（≈200KB+ min）**。
2. 优化落地后**未按自订规则复测 perf-baseline**（docs/perf-baseline 仍只有 2026-11-23 一份），LCP/INP 改善只是体积推断。
3. activities 元数据 chunk 随记录数线性增长（2048 条→109KB gzip；再 5 年约 +40%），中期考虑元数据也按年分片。
4. `dist/` 45MB 里 scenes 占 79%，Pages 传输不受影响但 clone 与 CI checkout 变慢——与 R7 合并决策。

## 8. 代码健康

### 8.1 统计口径双轨（最高优先技术债）
- `runningStats.ts` 自称唯一口径，但 **JourneyStats**（89-191：全局和/PB/PR 引擎/streak 读数据字段）与 **TrainingAnalysis**（42-106/209-292：周月分桶、心率阈值表、强度分箱）各养第二套；streak 有「数据字段 vs 前端计算」并存；地理聚合有「useActivities 按米 vs computeGeo 按 km」双轨。
- 格式化：配速两套（formatPaceSeconds vs utils.formatPace）、距离 toFixed 散布 7 处、时长三套、千分位三套。
- **后果**：同一个「平均配速」在不同卡片可能不同值；3.0 新指标无处安放。

### 8.2 孤儿代码岛（互相引用、无入口引用，grep 复核证实）
`SiteHero`（还读已废弃的 elevation_gain）、`LocationStat/*` 整目录、`YearsStat`（含 `hasOwnProperty('Total')` 恒 false bug）、`YearStat`、`Stat`、`SVGStat`、`LightsControl`、`useHover`、`utils/svgUtils`、`filterYearRuns` 族、`MAPBOX_TOKEN`/`MAP_LAYER_LIST`；依赖 `mapbox-gl`、`@mapbox/mapbox-gl-language` 无人 import；`gcoord` 路径休眠（NEED_FIX_MAP=false）。Python 侧死码：`get_garmin_secret.py`、`data_to_csv.py`、strava 工具面、`imported.json` 只写不读、DB 空列 `elevation_gain`、`bake-elevation.mjs`。

### 8.3 无障碍/移动端小缺陷
`RunMapButtons` 用 `<li onClick>` 不可键盘；`RunRow` 的 tr `aria-selected` 非规范；信息只放 `title`；RunMap 渲染体内改写 `props.geoData`；SectionHeader 死参数（调用方仍传 index/kicker）；Header/Footer/BrandNav 三份导航常量复制且顺序不一致；Layout 用运行时 prop-types。移动端总体良好（底部 BrandNav、表格 matchMedia 分页、clamp 流式尺寸、safe-area）。

### 8.4 文档过期项
CoreMetrics.tsx:80 与 JourneyStats:436-448 写死「设备未记录爬升/最大爬升 —」，与已回填的 1768 条 `climb_terrain` 自相矛盾；README 数据概览机器人正常但个别文案含硬编码年份（2015–2021）。

## 9. 与既往治理的对账

10-30 数据审计与 11-13 系统审计的修复项**均已在代码兑现**（run_id 修复+门禁、hiking 去重自动化、爬升回填、location_resolved、配额租约、brand-guard、轨迹分片/3D 按需、stats 单测新增）。仍未动：起终点展示模糊（本次升级为 P0 决策项）、data.db LFS 评估、深链 404 巡检、E2E。**新增发现**（既往未记录）：DATA_PUBLICATION 住址表述失实、FIT/gitignore 矛盾、Mapbox token 归属、perf 未复测。

## 10. 结论分类（任务书要求的明确回答）

- **必须保留**：COROS MCP 同步 + 配额租约 + processed 清单；数据入 git + 完整性门禁 + 分片双端对账；3D 地形与 scenes 脱敏体系；深链 urlState；brand-tokens/Brand Guard；诚实缺失语义；懒加载架构。
- **可直接改进**（本站代码上完善）：统计引擎收敛（§8.1）；RunTable 距离 chips；RunCalendar 自动切月；quickFilter/metric 入 URL；PB 引擎窗口法+漂移过滤；爬升纪录回填；world geojson 懒载；无障碍小项。
- **值得借鉴移植**（按本站体系重写）：goals 目标体系、多年贡献热力图、省级 choropleth、轨迹墙+聚类、PNG 导出。
- **不值得移植**：上游整体 UI/Tailwind v4、recharts、mapbox 方案、i18n、单文件数据加载、多平台同步器、`elevation_gain` 字段语义（映射到 climb_terrain）。
- **需新增独立模块**：`src/stats/` 统计引擎、`CareerHeatmap`、`ProvinceMap`、`goals` 配置、（二期）`TrackWall` + 聚类 Worker、`exportCard`。

执行计划、阶段验收与数据红线继承见 `RUNNING_3_ROADMAP.md`。
