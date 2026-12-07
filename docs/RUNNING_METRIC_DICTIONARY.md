# ACTIVE RUNNING 指标字典（Metric Dictionary）

> 生成：2026-12-07 · 基线 commit `dcddc34a` · 实测依据：2,048 条记录全量复算（脚本见审计存档）。
> 本字典是 ACTIVE RUNNING 3.0 的**口径唯一权威**：任何新页面/新卡片/新工作流引用下列指标，必须按此定义实现，且实现位置统一收敛到统计引擎（目标层 `src/stats/`，现 `src/utils/runningStats.ts`），**禁止在组件内重新发明**。

## 0. 全局约定（先于一切指标）

| 约定 | 规则 |
|---|---|
| 距离 | **米 (m)**。展示换算 `/1000` 保留 1 位小数（表格可 2 位），由格式化函数统一处理 |
| 时长 | 字段 `moving_time` 为字符串 `'H:MM:SS'`（无独立秒数字段）。计算前统一解析为**秒**；展示走统一格式化 |
| 速度 | `average_speed` 单位 **m/s**；配速 = `1000 / average_speed` 秒每 km（注意 0 除） |
| 爬升 | 权威字段是 **`climb_terrain`**（米，3D 地形烘焙，1768/2048 条）；`elevation_gain` 在 running 库中**恒空**（上游 3.0 组件若移植，一律映射到 `climb_terrain`）。`altitude_max`=最大海拔（米），与 climb_terrain 同源同覆盖 |
| 心率 | `average_heartrate` bpm，**缺失率 69.3%**（2015–2021 无心率臂带/设备时代）。缺失≠0：聚合时 `hrCount` 单独计数，展示带覆盖率注记 |
| 时间 | 展示与分桶一律用 `start_date_local`（活动地本地 naive，中国≈UTC+8）。`start_date` 为 UTC，**文本格式混杂**（1480 条裸串 + 568 条带 `+00:00`），任何解析必须容错两种（现惯例：`[:19]` 截断）。106 条遗留 UTC==local，时区语义缺失，不修复不回改 |
| 年份归属 | 按 `start_date_local` 年份（分片、SVG、streak、README 全部同源） |
| run_id | JSON number。**76 个 19 位 COROS id > 2⁵³**：文件文本精确、浏览器 parse 必舍入；scenes 键使用舍入形式，站内自洽。新代码规则：①不得用 Node/浏览器 JSON 往返重写 activities.json 后跳过 `repair_run_ids_rh.py`；②跨文件 join 优先 `start_date`+距离，不用 run_id；③展示用 `String(run_id)` |
| 缺失值语义 | **显示「—」，绝不补 0**（DESIGN/治理红线）；「无数据」与「值为 0」必须在 UI 与 JSON 中可区分 |
| 去重 | 三层：labelId 清单（下载层）→ `dedupe_activities`（A 同日双上传 ≤120s / B3 <100m 误触）→ 徒步重复清单（跨数据集 start±180s + 距离 2%，只增不删） |

## 1. 源数据契约

### 1.1 `src/static/activities.json`（2,048 条数组；构建期被 `plugins/splitActivities` 替换为元数据虚拟模块并剥离 `summary_polyline`→`has_track` 标记）

| 字段 | 类型 | 单位/格式 | 覆盖率 | 说明 |
|---|---|---|---|---|
| `run_id` | number | — | 100% | 主键；精度约束见 §0 |
| `name` | string | — | 100% | FIT 无名时按钟点补 Morning/… Run |
| `distance` | number | m | 100% | min 124 / 中位 12,352 / max 42,240 |
| `moving_time` | string | `H:MM:SS` | 100% | 移动时间（非 elapsed） |
| `elapsed_time` | — | — | 0%（仅 DB） | JSON 不导出 |
| `type` / `subtype` | string | — | 100% / 19.1% | 全站恒 `Run` |
| `start_date` | string | UTC naive（568 条带 `+00:00`） | 100% | 解析容错见 §0 |
| `start_date_local` | string | 本地 naive | 100% | **展示/分桶权威字段** |
| `location_country` | string | 反地理编码全地址（含街道+邮编） | 85.3% | ⚠️ 隐私敏感（审计 §6）；展示宜降粒度 |
| `location_resolved` | string | 市/国级 | 4.4%（91 条） | 离线多边形兜底，不覆盖上字段 |
| `summary_polyline` | string | Google v5，WGS84 | 89.3% | 构建期剥离到 `data/tracks/tracks-<year>.json` |
| `average_heartrate` | number | bpm | 30.8% | 1 条 =0（2017 遗留，按缺失处理） |
| `average_speed` | number | m/s | 100% | 与 distance/moving_time 一致性中位误差 0.0000 |
| `streak` | number | 天 | 100% | **数据字段版**（生成时算）；与前端按日期计算版并存是已知双轨，3.0 收敛到引擎计算 |
| `altitude_max` | number | m（海拔） | 86.3%（1768） | 3D 烘焙回填 |
| `climb_terrain` | number | m（累计爬升） | 86.3%（1768） | **爬升权威** |

### 1.2 衍生发布件（全部由同一统计引擎生成并带对账门禁）

- `public/data/career-summary.json` / `yearly-summary.json` / `yearly-activities/all/<year>.json` / `data-manifest.json`——数据公开件（含 sha256 逐片校验、`reconciled=true`）；**页面运行时不消费**。
- `dist/data/tracks/tracks-<year>.json`——`{run_id, summary_polyline}` 按年几何桶，运行时 fetch。
- `public/scenes/<id>.scene(+.json)`——3D 地形（VSCN 二进制，投影米制**无绝对坐标**）；`src/static/scenes.json` 为 run_id(舍入形式字符串)→hash 索引。
- `public/data-watermark.json`——新鲜度水印（latest_activity_date/count/checksum），active-watch 巡检契约。

## 2. 原子指标（一条活动上直接可读）

| 指标 | 定义/公式 | 单位 | 现状实现 | 3.0 权威落点 |
|---|---|---|---|---|
| 距离 | `distance` | m | 各处直读 | 引擎 |
| 移动时长 | `parseHMS(moving_time)` | s | `convertMovingTime2Sec` | 引擎 |
| 平均配速 | 口径 A（展示单条）：`1000/average_speed`；口径 B（聚合）：见「加权配速」 | s/km | **两套格式化并存**：`runningStats.formatPaceSeconds`（新）与 `utils.formatPace`（旧），RunRow/TerrainCard/JourneyStats 混用 | 统一 `formatPace(secondsPerKm)` |
| 平均心率 | `average_heartrate`（null≠0） | bpm | 直读 | 引擎 |
| 爬升 | `climb_terrain` | m | 直读（1768 有值） | 引擎 |
| 日期时间 | `start_date_local` | 本地 | 直读 | 引擎 |

## 3. 聚合指标（区间/集合上的口径）

| 指标 | 权威定义 | 现状实现 | 目标落点 |
|---|---|---|---|
| **总跑量** | `Σ distance`（范围内全部记录，不做距离过滤） | `runningStats.computeTotals` ✅；但 `JourneyStats:89-107` 另养一份（且用 distance/average_speed 反推总时长） | 引擎（唯一） |
| **加权配速** | `Σ moving_time / (Σ distance / 1000)`（总移动时间÷总距离）——**非**配速算术平均 | `runningStats` ✅（tests/stats.test.mjs 覆盖） | 引擎 |
| 频次 | `条数 / 自然周数（ISO 周）`；范围含首末活动周 | `TrainingAnalysis:286-292` 内联 | 下沉引擎 |
| 最长/最快单条 | `max(distance)` / `min(pace)`，排除 §4 排除集 | `JourneyStats:117-180` 内联 | 引擎（PB 引擎） |
| **streak（连续跑日）** | 按 `start_date_local` 日期去重后连续天数；当前值=截至最近活动日，历史值=max | **双轨**：数据字段 `run.streak`（JourneyStats:103）vs `runningStats:199-214` 前端计算 | 引擎计算为准；数据字段仅作兼容显示 |
| 距离分布（周/月柱图） | ISO 周桶 / 自然月桶，桶内 Σ distance | `TrainingAnalysis:42-106` 内联 | 下沉引擎（`buildWeekBuckets/buildMonthBuckets`） |
| 年度序列 | `buildYearSeries`（km、时长、次数、配速…） | `runningStats:258-277` ✅ | 保持 |
| 日历热力 | 日 Σ distance → 6 级色阶 `calendarLevel` | `runningStats:419-425` ✅ | 保持 |
| **心率区间** | 固定阈值分箱：Z1 <120 / Z2 120–139 / Z3 140–154 / Z4 155–169 / Z5 ≥170（仅 average_heartrate，非区间数据；覆盖率注记必显） | `TrainingAnalysis:209-235` 内联常量 | **阈值表进引擎/配置**，UI 引用；阈值调整属口径变更，需同步改本字典 |
| 强度比例 | 轻 <140 / 中 140–159 / 重 ≥160 bpm（同上仅均值可用） | 同上内联 | 同上 |
| 心率覆盖率 | `有 HR 条数 / 范围条数`，展示于相关图卡 | CoreMetrics:54-56、TrainingAnalysis:282+ | 引擎 |
| **PB（距离窗口纪录）** | 对 5K/10K/半马/全马：在 `[目标×0.98, 目标×1.05]` 距离窗口内取 `moving_time` 最小；**GPS 漂移过滤**＝必须有轨迹（`has_track` 或 polyline）且整体配速在 3:00–8:00 /km 安全带；无候选显示「—」不估算 | ✅ 已实现：`runningStats.buildPersonalBests` + JourneyStats「官方距离实测」卡（与旧「最快时间估算」卡并列，语义分离） | 单测覆盖窗口/漂移/无轨迹路径 |
| 爬升纪录 | `max(climb_terrain)`（3D 地形实测回填 1768 条，非设备原生上报，披露随卡显示） | ✅ 已实现：JourneyStats PB 卡「最大单次爬升」；单日/单月累计上限暂无卡片、未实现 | 引擎 |
| **年度目标进度** | 基础目标 1,600 km/年、奋斗目标=次年年号 km（`src/config/goals.ts` 唯一配置源）；asOf 用真实日历（进行中=今天，收官年=12-31）；去年同期＝同月同日窗；全年预计仅当年进度 ≥15% 才给；无去年数据 `null`→「—」 | ✅ 已实现：`runningStats.computeGoalProgress` + GoalsCard（季度主题按计划第三版） | 只认全量 career：城市/类型快筛不改年度事实 |
| 贡献热力图 | 复用 `calendarLevel` 六级色阶；周一为首列、周为列；「全部年份」为逐年轻量总览；今日描边按 Asia/Shanghai | ✅ 已实现：`CareerHeatmap`（点击日格→selectDate 深链） | 单年与日历同口径 |
| 省级足迹 | 按 `locationForRun().province` 精确解析聚合（非字符串包含）；着色为绝对档位 0.5/10/50/200/1,000 km；点击省→`quickFilter kind='province'` 全站联动 | ✅ 已实现：`runningStats.computeProvinceStats` + `ProvinceMap`（省界懒加载 `utils/mapGeo.ts`） | 海外/无法定位记录不参与着色并在卡内披露 |
| 轨迹墙 | 按年 tab；几何走 tracks 分片按需拉取；每卡统一比例绘入 100×100 视窗、>300 点抽稀；无 GPS 虚线占位 | ✅ 已实现：`TrackWall`（点击→selectRun 地图/地形） | 进度文案 n/m 为「已绘制/有几何」 |
| 地理足迹 | 国家/省/市 distinct 计数；城市榜按距离排序（**按 km 累加**，与旧 useActivities 按米累加二选一，统一用 computeGeo） | 双轨：`useActivities:10-47` vs `runningStats.computeGeo` | `computeGeo` 为唯一 |
| 覆盖率类（爬升烘焙/轨迹/地点） | 有值条数占比，在「数据说明」区披露 | RunningDashboard/index:69-85 | 保持并移入引擎 |

## 4. 排除规则（哪些记录不进哪些统计）

| 规则 | 范围 | 依据 |
|---|---|---|
| `type != Run` 不进 running 统计 | 全部 | `coros_mcp_sync.py:61` sportType 100–103；引擎过滤有单测 |
| 「疑似忘关表」：时长 >4h 且均速 <6km/h 不进**分析类**图表（KPI 总量是否包含须显式声明，当前仅 `RunningDashboard/index:56-64` 内联过滤） | 周月年分析 | 慢配速 18 条为有意保留的历史记录（手表误挂类），非数据污染 |
| GPS 漂移：白名单删分量/删幻影（非白名单永不触碰） | 轨迹显示 | `fix_gps_drift_rh.py` 护栏逻辑 |
| 徒步重复清单命中的记录 | 全部（已从 JSON+DB 删除） | `exclude_hiking_dupes_rh.py` |
| 距离 <100m 误触（B3） | 全部（同步时已删） | `dedupe_activities.py` |

## 5. 格式化函数权威表（3.0 收敛后全仓唯一）

| 用途 | 唯一入口 | 现存的重复实现（应消灭） |
|---|---|---|
| 配速 | `formatPaceSeconds(secPerKm)` | `utils.formatPace`（JourneyStats/RunRow/TerrainCard 在用）、RunTable `1000/speed` |
| 距离 | `formatDistanceKm(m)` | `(m/1000).toFixed(2)` ×7 处、`Math.round` 版 fmtKm |
| 时长（长式） | `formatDurationLong(sec)` | `utils.formatRunTime`（分钟粗化版）、`JourneyStats.fmtDuration` |
| 时长（钟面） | `formatRunClock(sec)` | — |
| 千分位 | 引擎内 `toLocaleString('en-US')` | `utils.intComma` |
| 日期短标签 | 引擎 `fmtDate` 系列 | `Profile.dotDate` 私有实现 |

## 6. 已知数据缺陷登记（不改数据，只约束口径）

1. `start_date` 混合格式 568 条（R8）——解析必须 `[:19]` 容错，**禁止**引入严格解析库直灌。
2. 106 条 UTC==local——无法复原，涉及时区统计只用 `start_date_local`。
3. 心率 1 条 =0（run 282221091）——按缺失处理（现前端行为正确）。
4. 爬升存疑 1 条（159m/1.8km，run 9223370516207901807）——保留；引擎不做自动爬升异常剔除（无逐段数据无法证伪）。
5. 心率整体缺失 69.3%——所有心率类指标必须带覆盖率语境，禁止全史平均后冒充趋势。
