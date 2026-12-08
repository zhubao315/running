# ACTIVE / RUNNING 构建与数据对账报告（2026-12-08）

> Summary-First 改造的构建门禁与逐字段对账结果。
> 原则：**统计只有一套引擎**（`src/utils/runningStats.ts`），分片产物必须与全量结果逐字段相等，
> 原始数据（`src/static/activities.json`）一个字节未改（`source_checksum` 为证）。

## 1. 构建链路（保留机制，未新建第二套）

```
pnpm build
 = scripts/build-data-shards.mjs   # 摘要 + 分片 + 对账（Vite SSR 加载真引擎）
 + vite build                       # plugins/splitActivities.ts 剥 GPS → data/tracks/tracks-<年>.json
 → scripts/verify-dist.mjs         # 产物断言（8 bundle、12 track 文件、polyline 不入库）
 → ci.yml：lint / tsc / node --test（21 例）/ build / verify-dist / Playwright 冒烟
```

## 2. 逐字段对账（`public/data/data-manifest.json` → `scopes.all.reconciliation`）

| 对账项 | 全量 | 分片并集 | 结果 |
|---|---|---|---|
| 总活动次数 | 2,048 | 2,048 | ✅ exact |
| 总里程 | 24,729.84 km | 24,729.84 km | ✅ exact |
| 总时间 | 8,216,912 s | 8,216,912 s | ✅ exact |
| 加权配速 | 5:32 /km | 5:32 /km | ✅ exact |
| 各年度活动数 / 里程（12 年） | 逐年 | 逐年 | ✅ 经 totals+monthly 覆盖 |
| 各月统计（135 个月） | `buildMonthSeries` | 同 | ✅ identical |
| PB（5K/10K/半马/全马官方窗口） | `buildPersonalBests` | 同（同 id/时间/日期） | ✅ identical |
| 爬升 | 1,768 条 / 125,712.8 m | 1,768 条 / 125,712.8 m | ✅ identical（排序求和消除浮点次序噪声） |
| 心率覆盖 | 629 条（30.7%）· 均值 148.22 | 629 条 · 148.22 | ✅ exact |
| 去重丢弃数 dropped | 0 | 0 | ✅ |

任一项不等 → **构建直接失败**（非警告）。爬升采用先排序再求和，保证多重集相同即逐位相等。

## 3. 摘要 UI 标量（构建期引擎产出，首屏零请求）

`career-summary.json → scopes.all.ui`：爬升可恢复条数（1,768）、疑似忘关表条数、国/省/市足迹数。
UI 只渲染这些标量，不再运行时重算——页面数字与仓库产物同源。

## 4. 原始数据完整性

- `source_checksum = sha256:fb4ec45f…38415`（与改造前同一哈希）。
- 本次改动全部为读取/构建衍生物；`git diff` 不含任何 `src/static/activities.json`、tracks、scenes 变更。
- `run_id > 2^53` 的 76 条 legacy id 行为不变（契约禁止 Node 往返后按原值使用；本次全部对账在同一 JSON 解析值上进行，全量/分片两侧一致）。

## 5. 运行期防偏差设计

- 首页数字 = 构建期摘要（上表为其正确性背书）；明细 = 与旧页面**同一引擎同一函数**处理分片记录。
- `tests/activityStore.test.mjs`（8 例）锁死：会话缓存、并发去重、超时信号、瞬时错误重试、404 终态不重试风暴、跨分片排序、快照版本化（防过期视图）、boot 只取最近两年。
- 未知年份（如手输 `?year=2011`）不发起请求，视图自然走空态。
