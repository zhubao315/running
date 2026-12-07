# ACTIVE RUNNING 3.0 升级任务书（Roadmap）

> 生成：2026-12-07 · 依据：`RUNNING_3_AUDIT.md` / `RUNNING_FEATURE_MATRIX.md` / `RUNNING_METRIC_DICTIONARY.md`。
> 上位文档：`docs/ACTIVE_ROADMAP.md`（本任务书是其 RUNNING 条目的 3.0 展开，P2「Performance Lab」内容并入 Phase 2）。
> 定位：本阶段只规划不重构；每 Phase 独立可发布、可回滚，全部在现有 CSS Modules + 分片数据层上施工。

## 铁律（继承治理轮，任何 Phase 不得违反）

1. 不整体引入上游 `yihong0618/run` 代码；只按矩阵重写移植。
2. 不改 COROS MCP 同步架构、不重建历史数据（涉及历史重写的一切操作需单独批准）。
3. 每个新指标先写入 `RUNNING_METRIC_DICTIONARY.md` 再写代码；统计只准落在统计引擎，UI 不发明口径。
4. 缺值「—」不补 0；不虚构功率/踏频/热量；数据改动一律 `--execute` 显式执行 + git 可回滚。
5. 每阶段交付：修改文件清单、功能增减及原因、**统计数据 diff 证明**（除声明的口径变更外必须为零变化）、移动端截图、构建日志。
6. 品牌令牌唯一编辑路径：`active-watch/brand/` → sync → 各仓复制，Brand Guard 必须绿。

---

## Phase 0 · 风险整改与一致性（先行，约 1 个工作会话）

**不新增功能，只消灭「文档与事实矛盾」和静默故障面。**

- [ ] **隐私声明矛盾处置（决策项，默认推荐降粒度）**：`location_country` 展示层降粒度到区/市（前端 formatter 级，不动数据）；同步器对新记录输出区级地址；`DATA_PUBLICATION.md` §2 与 `ACTIVE_PRIVACY_AUDIT.md` 同步修订（并补记 running 自身 data.db/parquet 公开事实）。若选择「改声明不动数据」，两文档措辞必须直白到「街道级起跑地址」。
- [ ] **地图默认缩放限流**：`getBoundsForGeoData` 单跑 fitBounds 增加 `maxZoom≈10.5`，起终点 Marker 保留；与上一项组合后重估是否仍需轨迹模糊（默认不做，保留决策记录）。
- [ ] **FIT 出库**：`git rm --cached FIT_OUT/*.fit`（磁盘保留，.gitignore 生效）；注释与事实对齐。
- [ ] **删除硬编码 Mapbox token**（`const.ts` MAPBOX_TOKEN 与 MAP_LAYER_LIST，本站不用 mapbox）。
- [ ] **爬升矛盾修复**：CoreMetrics.tsx:80「未记录爬升」文案删除；JourneyStats「最大爬升」卡用 `climb_terrain` 回填实际纪录（此改动属口径变更，登记入字典）。
- [ ] **孤儿代码清退**：§8.2 清单整体删除（含 mapbox-gl/@mapbox/mapbox-gl-language 依赖、gcoord 休眠路径保留但登记）；`assets/index.tsx` glob 与 svg 产物连带清理。
- [ ] **管线守卫**：bake `--prune` 前加最小记录数守卫（R9）；同步游标挪到持久路径或并入 watermark（R4）；同步末尾增加「窗口内 todo vs 实际入库」核对，未入库不进 processed（R5）。
- [ ] **perf-baseline 复测**：按 `PERF_BASELINE.md` 规程跑 `perf_baseline.py` 落档 `docs/perf-baseline/running.json`（12 月值），此后每个 Phase 发布后复测一次。
- [ ] **异地镜像（R1）**：weekly cron 把 `data.db + activities.json + parquet` 推到私有备份仓（或对象存储），只追加不历史重写。

**验收**：Brand Guard/CI 全绿；`data-watermark` 数字连续；除声明项外 activities.json 逐字节 diff 为零；隐私文档三处（DATA_PUBLICATION / ACTIVE_PRIVACY_AUDIT / .gitignore 注释）与 `git ls-files` 实况一致；perf 基线更新且有新旧对比表。

## Phase 1 · Running Statistics Engine 收敛（最大技术债，约 2–3 个工作会话）

**目标：统计与 UI 彻底解耦；`src/stats/` 成为唯一口径；UI 组件变成纯渲染层。**

- [ ] 建 `src/stats/` 命名空间（`totals.ts` / `buckets.ts` / `pb.ts` / `hr.ts` / `geo.ts` / `streak.ts` / `format.ts`），以现有 `runningStats.ts` 为核迁移扩展，保持模块级纯函数 + Vite SSR 可加载（tests 机制不变，`build-data-shards` 继续用同一引擎）。
- [ ] **迁移内联统计**：TrainingAnalysis 周/月分桶与心率分箱阈值表（阈值常量入 `hr.ts` 并注释指向字典）；JourneyStats 全局和/PB/PR/候选排序；RunningDashboard 数据可信度覆盖率计算；DayDetail/RunTable 排序键。
- [ ] **格式化统一**：按字典 §5 表收敛到 `format.ts` 一套；删除 `utils.ts` 旧格式化与散落 toFixed/千分位实现（调用点全替换）。
- [ ] **streak 单一口径**：引擎按 `start_date_local` 计算为唯一权威；`run.streak` 数据字段退化为兼容显示或删除。
- [ ] **地理聚合单轨**：`computeGeo` 为唯一实现，删 useActivities 内旧聚合。
- [x] **PB 引擎升级（字典 §3 新定义）**（adb747cd：buildPersonalBests＋「官方距离实测」卡）：5K/10K/半马/全马增「距离窗口实际纪录」+ GPS 漂移过滤（配速 3–8 min/km 带、polyline 存在），与现有估算列并排「实际/估算」。
- [ ] **测试扩张**：分桶边界（跨年周/闰年/月初月末）、心率分箱边界、PB 窗口与漂移过滤、格式化兜底——目标 `tests/` 覆盖引擎全部公开函数；CI 仍只跑 `pnpm ci`（不加时长负担）。
- [x] world GeoJSON 摘出首屏（8a809f49：utils/mapGeo.ts 动态 import，RunMap 缩到全球视野才拉 world）：`geoJsonForMap` 改为随 RunMap 动态 import（**验收后 eager JS 应 −≈200KB min**）。

**验收**：改造前后同一时刻的 career-summary/yearly-summary/日历/所有 KPI 卡数字**逐字节一致**（口径变更仅限字典已登记的 PB 新增列与爬升回填）；`pnpm ci` 绿；首屏 eager gzip 下降且写入 perf-baseline；组件内 grep 不再出现 Σ、toFixed、硬编码心率阈值。

## Phase 2 · 训练能力（Personal Running Intelligence 主体，约 3–4 个会话）

- [x] **goals 目标体系**（6f42c9aa：落地为双目标进度条卡 GoalsCard＋季度主题 chip，非三卡）：`src/config/goals.ts`（年/月/周，km 或小时，含启用开关）；CoreMetrics 下方新增三张进度卡（本周期 vs 目标、时间进度对照、去年同期虚影）——只读引擎数据，无新依赖。
- [x] **CareerHeatmap 多年贡献热力图**（4e73e370：单年＋全部年份两模式）：GitHub 式日格（单年 + 滚动多年窗口起步，'all' 后置）；数据走 `buildDayMap`；色阶用 brand-tokens running accent 衍生，遵守 DESIGN.md 禁则；点击日格 → 现有 DayDetail 深链。
- [ ] **配速进化**：同距离带（5–10K/10–半马/半马–全马）年度加权配速对比（引擎新函数，字典登记）；只用移动时间口径，缺心率不影响。
- [ ] **训练一致性**：周跑量变异系数、月度出勤率、长距离占比（>50% 月跑量的单条占比）——全部纯函数入引擎并补单测。
- [ ] 心率趋势（仅 30.8% 覆盖的诚实版）：按年「有心率记录的均值 ± 覆盖率」折线，覆盖率 <30% 的年份灰显。

**验收**：每个新数字有引擎单测 + 字典条目；移动端 390px 无横向溢出；热力图 12 年全量渲染 <100ms 交互无感（INP 复测佐证）；暗/亮双主题对照截图。

## Phase 3 · 空间与探索（约 2–3 个会话）

- [x] **ProvinceMap**（8a809f49：按累计 km 绝对档位 0.5/10/50/200/1000 着色；点击→全站 province 快筛而非仅 RunMap）：纯 SVG 省 choropleth（按活动数着色，hover 省名+次数，点击省 → RunMap 过滤联动）；省界 GeoJSON 懒加载（吸取 utils.ts 静态 import 教训，禁止进 eager 链）；省解析复用本地 location 解析链（location_resolved/location_country 兼容三种格式）。
- [ ] **RunTable 距离筛选 chips**（≥10/20/40km）+ quickFilter/selectedMetric **写入 URL**（urlState 扩展 + 深链校验）。
- [ ] **日历选中自动切月**（选中活动所在月自动导航）。
- [x] **PNG 导出（exportCard）**（2ebcb6d3：goals/heatmap/provinces/wall 四卡 ExportableCard；YearTrend/PB 卡暂未接）：热力图、YearTrend、PB 卡三类，`html-to-image`（唯一新增依赖，pixelRatio 2，导出遵守当前主题）；先做热力图一张验证。
- [x] **TrackWall 轨迹墙（二期）**（2ebcb6d3＋e2634ec0 修 tick 依赖；聚类 Worker 仍后置）：按年分片取 polyline 渲 SVG 缩略墙 + 年份筛选；起终点聚类 Worker 后置到墙稳定后；整墙导出复用 exportCard。

**验收**：ProvinceMap 点击联动与 URL 深链可分享复现；chips 筛选后所有卡/图/表口径同步变化且与引擎对账一致；导出 PNG 无 CORS/字体缺失；新增路由级懒加载不拖累首屏（perf-baseline 复测 ±3% 内）。

## Phase 4 · 工程长效（穿插执行）

- [ ] E2E：Playwright 关键路径（加载→选活动→地图→3D→深链回放）× 3 视口；先本地 `pnpm e2e`，稳定后挂 deploy job（CI 时长不动）。
- [ ] 元数据按年分片评估（activities 109KB gzip 的 5 年后预案，触发条件：>150KB）。
- [ ] run_id 字符串化长期方案（影响 scenes 键、has_track、外部数据公开件 schema——**需单独批准**，先写迁移方案不实施）。
- [ ] 仓库瘦身决策：scenes 45MB 与 data.db 是否 LFS/拆分仓（历史重写，单独批准）。
- [ ] running-tick 监控：给 cycling Running Tick 的失败加 active-watch 巡检项（现有 watermark 报警保留）。
- [ ] 无障碍修复清单：RunMapButtons 键盘化、RunRow aria-selected 语义修正、title 信息改可见 tooltip。
- [ ] `verify-shards` + `smoke-theme` 挂入 CI（评估时长后）。

## 里程碑与依赖

| Phase | 前置 | 可并行 |
|---|---|---|
| 0 | 无（隐私降粒度/地图限流需用户拍板二选一） | FIT 出库、文档修订可与任何阶段并行 |
| 1 | Phase 0 的死码清退（缩小迁移面） | world geojson 摘除可提前单独做 |
| 2 | Phase 1（所有新功能直接写进引擎） | goals 配置壳可与 Phase 1 并行 |
| 3 | Phase 1；ProvinceMap 独立于 TrackWall | TrackWall 明确二期 |
| 4 | 各 Phase 交付后穿插 | E2E 可早于全部完成起步 |

## 全局验收（3.0 完成的定义）

1. `src/` 内统计计算全部可 grep 溯源到 `src/stats/`；格式化一套；指标字典与代码一一对应。
2. 四张新能力卡（goals 进度 / 多年热力图 / 省地图 / 实际 PB）上线且移动端合格；上游借鉴项无一携带 Tailwind/mapbox/recharts。
3. 数据链路零回归：任意两日的 watermark checksum 可解释（新数据或声明变更）；完整性门禁、Brand Guard、verify-* 全绿。
4. perf-baseline 至少三条时间序列（11-23 / 12 月 / 完工日），首屏 eager gzip ≤ 完工时基线。
5. 隐私整改后：clone 仓库不再含 FIT；页面默认视图与公开声明互相印证；三份文档与实况一致。
6. 用户清单的 16 个旧组件语义全部被新结构承接或显式废弃（孤儿岛不存在于仓库中）。
