import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

// 复用 build-data-shards.mjs 的加载方式：Vite SSR loader 解析 @/ 别名与 TS，
// 与页面使用同一个统计引擎，不另起一套口径。
const server = await createServer({
  root: process.cwd(),
  server: { middlewareMode: true },
  appType: 'custom',
  logLevel: 'error',
});
let stats;
try {
  stats = await server.ssrLoadModule('/src/utils/runningStats.ts');
} finally {
  await server.close();
}

const {
  buildDataset,
  computeTotals,
  availableYears,
  daysInMonth,
  firstWeekdayOffset,
  filterRunsByScope,
  formatPaceSeconds,
  formatDurationLong,
  computeGoalProgress,
  currentLocalYear,
  extendYearSeries,
} = stats;

const act = (over = {}) => ({
  run_id: 1,
  name: 'test run',
  distance: 10000,
  moving_time: '0:50:00',
  type: 'run',
  subtype: 'run',
  start_date: '2024-03-01 08:00:00',
  start_date_local: '2024-03-01 08:00:00',
  average_speed: 10 / 3,
  streak: 1,
  ...over,
});

test('buildDataset 只收 run 类型，其他运动计入 dropped', () => {
  const ds = buildDataset([
    act({ run_id: 1, type: 'run' }),
    act({ run_id: 2, type: 'cycling' }),
    act({ run_id: 3, type: 'hiking' }),
  ]);
  assert.equal(ds.runs.length, 1);
  assert.equal(ds.dropped, 2);
  assert.equal(ds.runs[0].run_id, 1);
});

test('buildDataset 按 run_id 去重', () => {
  const ds = buildDataset([act({ run_id: 1 }), act({ run_id: 1 }), act({ run_id: 2 })]);
  assert.equal(ds.runs.length, 2);
  assert.equal(ds.dropped, 1);
});

test('无效距离 / 时长 / 日期被丢弃，不补零', () => {
  const ds = buildDataset([
    act({ run_id: 1, distance: 0 }),
    act({ run_id: 2, moving_time: '' }),
    act({ run_id: 3, start_date_local: 'not-a-date' }),
    act({ run_id: 4 }),
  ]);
  assert.equal(ds.runs.length, 1);
  assert.equal(ds.dropped, 3);
  assert.equal(ds.runs[0].run_id, 4);
});

test('computeTotals 配速为总时长 / 总距离，而非逐条平均', () => {
  const ds = buildDataset([
    act({ run_id: 1, distance: 5000, moving_time: '0:20:00' }),
    act({ run_id: 2, distance: 10000, moving_time: '1:00:00' }),
  ]);
  const t = computeTotals(ds.runs);
  assert.equal(t.count, 2);
  assert.equal(t.distanceKm, 15);
  assert.equal(t.seconds, 4800);
  assert.ok(Math.abs(t.paceSecondsPerKm - 320) < 1e-9);
});

test('缺失心率时 hrAverage 为 null 而非 0', () => {
  const t = computeTotals(buildDataset([act({ run_id: 1 })]).runs);
  assert.equal(t.hrCount, 0);
  assert.equal(t.hrAverage, null);
});

test('availableYears 升序去重（页面层再反转展示）', () => {
  const ds = buildDataset([
    act({ run_id: 1, start_date_local: '2023-01-01 08:00:00' }),
    act({ run_id: 2, start_date_local: '2024-01-01 08:00:00' }),
    act({ run_id: 3, start_date_local: '2024-06-01 08:00:00' }),
  ]);
  assert.deepEqual(availableYears(ds.runs), [2023, 2024]);
});

test('日历：闰年天数与周一优先偏移', () => {
  assert.equal(daysInMonth(2024, 2), 29);
  assert.equal(daysInMonth(2023, 2), 28);
  assert.equal(firstWeekdayOffset(2024, 3), 4); // 2024-03-01 周五，Mon=0
});

test('filterRunsByScope 按日期 / 年 / 月过滤', () => {
  const ds = buildDataset([
    act({ run_id: 1, start_date_local: '2024-03-01 08:00:00' }),
    act({ run_id: 2, start_date_local: '2024-04-01 08:00:00' }),
    act({ run_id: 3, start_date_local: '2023-04-01 08:00:00' }),
  ]);
  assert.equal(filterRunsByScope(ds.runs, { date: '2024-03-01' }).length, 1);
  assert.equal(filterRunsByScope(ds.runs, { year: 'all', month: null }).length, 3);
  assert.equal(filterRunsByScope(ds.runs, { year: 2024, month: 4 }).length, 1);
  assert.equal(filterRunsByScope(ds.runs, { year: 2023, month: null }).length, 1);
});

test('格式化函数对 null / 非法值返回 —', () => {
  assert.equal(formatPaceSeconds(null), '—');
  assert.equal(formatPaceSeconds(0), '—');
  assert.equal(formatDurationLong(null), '—');
  assert.equal(formatDurationLong(-1), '—');
  assert.equal(formatPaceSeconds(330), `5'30"`);
});

test('computeGoalProgress 进行中：YTD、同期去年、按当前节奏预计', () => {
  const runs = buildDataset([
    // 2025 同期对比样本
    act({ run_id: 1, start_date_local: '2025-03-10 08:00:00', distance: 10000 }),
    act({ run_id: 2, start_date_local: '2025-03-20 08:00:00', distance: 20000 }),
    // 2026 进度样本：截至 6-30 累计 50 km
    act({ run_id: 3, start_date_local: '2026-01-15 08:00:00', distance: 30000 }),
    act({ run_id: 4, start_date_local: '2026-06-30 08:00:00', distance: 20000 }),
    // 2026-06-30 之后，asOf 之前不计入
    act({ run_id: 5, start_date_local: '2026-08-01 08:00:00', distance: 99000 }),
  ]).runs;

  const goal = { baseKm: 100, stretchKm: 110, themes: ['a', 'b', 'c', 'd'] };
  const p = computeGoalProgress(runs, 2026, goal, new Date('2026-06-30T12:00:00'));

  assert.ok(p);
  assert.equal(p.complete, false);
  assert.equal(Math.round(p.ytdKm), 50); // 30 + 20
  assert.equal(p.count, 2);
  assert.equal(p.activeDays, 2);
  assert.equal(Math.round(p.samePeriodLastYearKm ?? 0), 30); // 去年 6-30 前：3-10 的 10 + 3-20 的 20
  // 上半年 ≈ 50%，预计全年 ≈ 100 km
  assert.ok(p.timePct > 0.49 && p.timePct < 0.51);
  assert.ok(Math.abs((p.projectedKm ?? 0) - 100) < 2);
  assert.equal(Math.round(p.remainingBaseKm), 50);
  assert.equal(Math.round(p.remainingStretchKm), 60);
  assert.ok(p.remainingWeeks >= 25 && p.remainingWeeks <= 27);
});

test('computeGoalProgress 收官年与无去年数据：同期为 null，complete 为真', () => {
  const runs = buildDataset([
    act({ run_id: 1, start_date_local: '2026-02-10 08:00:00', distance: 15000 }),
    act({ run_id: 2, start_date_local: '2026-12-31 08:00:00', distance: 15000 }),
  ]).runs;
  const goal = { baseKm: 100, stretchKm: 110 };
  // 站在 2027 看 2026：全年收官
  const p = computeGoalProgress(runs, 2026, goal, new Date('2027-05-01T12:00:00'));
  assert.ok(p);
  assert.equal(p.complete, true);
  assert.equal(Math.round(p.ytdKm), 30);
  assert.equal(p.timePct, 1);
  // 2025 无任何记录 → 去年同期为 null，不猜 0
  assert.equal(p.samePeriodLastYearKm, null);
  // 未来年份还没开始 → null
  assert.equal(
    computeGoalProgress(runs, 2030, goal, new Date('2026-06-30T12:00:00')),
    null
  );
  // 该年无记录 → null
  assert.equal(
    computeGoalProgress(runs, 2019, goal, new Date('2026-06-30T12:00:00')),
    null
  );
});

test('buildPersonalBests 距离窗口 + GPS 漂移过滤', () => {
  const track = { summary_polyline: 'a'.repeat(30) };
  const runs = buildDataset([
    // 全马窗口 41.35–44.3km：窗口内 4:00:00 是真 PB
    act({
      run_id: 1,
      start_date_local: '2026-09-25 07:00:00',
      distance: 42240,
      moving_time: '3:59:08',
      average_speed: 42240 / (3 * 3600 + 59 * 60 + 8),
      ...track,
    }),
    // 更慢但同样在窗口内 → 不夺标
    act({
      run_id: 2,
      start_date_local: '2025-03-02 07:00:00',
      distance: 42000,
      moving_time: '4:20:00',
      average_speed: 42000 / (4 * 3600 + 20 * 60),
      ...track,
    }),
    // 窗口外（50km 超马配速很好）→ 不收
    act({
      run_id: 3,
      start_date_local: '2025-06-01 07:00:00',
      distance: 50000,
      moving_time: '4:00:00',
      average_speed: 50000 / 14400,
      ...track,
    }),
    // 窗口内但配速快出安全带（漂移造出的幻影 10K）→ 不收
    act({
      run_id: 4,
      start_date_local: '2025-08-01 07:00:00',
      distance: 10100,
      moving_time: '0:25:00',
      average_speed: 10100 / 1500,
      ...track,
    }),
    // 窗口内、配速正常但无轨迹 → 无法验证，不收
    act({
      run_id: 5,
      start_date_local: '2025-09-01 07:00:00',
      distance: 10050,
      moving_time: '0:50:00',
      average_speed: 10050 / 3000,
    }),
    // 真 10K 纪录
    act({
      run_id: 6,
      start_date_local: '2026-04-18 07:00:00',
      distance: 10000,
      moving_time: '0:47:30',
      average_speed: 10000 / 2850,
      ...track,
    }),
  ]).runs;

  const pbs = stats.buildPersonalBests(runs);
  assert.equal(pbs.length, 4);
  const full = pbs.find((p) => p && p.meters === 42195);
  const ten = pbs.find((p) => p && p.meters === 10000);
  assert.ok(full && full.seconds === 3 * 3600 + 59 * 60 + 8);
  assert.equal(full.run.run_id, 1);
  assert.ok(ten && ten.seconds === 2850);
  assert.equal(ten.run.run_id, 6);
  // 5K 与半马窗口内没有合格记录 → null，不编数
  assert.equal(pbs.find((p) => p && p.meters === 5000), undefined);
  assert.equal(pbs[0], null);
  assert.equal(pbs[2], null);
});

test('computeProvinceStats 聚合排序并跳过无省份记录', () => {
  const provinces = stats.computeProvinceStats([
    { province: '浙江省', distanceKm: 10.5 },
    { province: '', distanceKm: 8 },
    { province: '浙江省', distanceKm: 4.44 },
    { province: '上海市', distanceKm: 12 },
  ]);
  assert.deepEqual(provinces, [
    { province: '浙江省', count: 2, distanceKm: 14.9 },
    { province: '上海市', count: 1, distanceKm: 12 },
  ]);
  assert.equal(provinces[0].distanceKm, 14.9);
});

test('跨年默认范围：当前年份取本地日历，不依赖最新运动记录', () => {
  // 本地时区下 2027-01-01 00:30 仍属 2027，即使上一条记录停在 2026-12-25
  assert.equal(currentLocalYear(new Date(2027, 0, 1, 0, 30)), 2027);
  assert.equal(currentLocalYear(new Date(2026, 11, 31, 23, 30)), 2026);

  const summary = [{ year: 2025, count: 2, distanceKm: 20 }, { year: 2026, count: 3, distanceKm: 30 }];
  const extended = extendYearSeries(summary, 2027);
  assert.deepEqual(extended.map((p) => p.year), [2025, 2026, 2027]);
  assert.equal(extended[0].count, 2);
  assert.equal(extended[2].count, 0);
  assert.equal(extended[2].distanceKm, 0);
  assert.equal(extended[2].firstDate, null);
  assert.equal(extended[2].paceSecondsPerKm, null);
  // 已包含当前年时不再重复追加
  assert.equal(extendYearSeries(extended, 2027).length, 3);
  // buildYearSeries 也支持把无记录年份补齐为零行
  const runs = buildDataset([act({ run_id: 1, start_date_local: '2026-12-25 08:00:00' })]).runs;
  const series = stats.buildYearSeries(runs, 2027);
  assert.deepEqual(series.map((p) => p.year), [2026, 2027]);
  assert.equal(series[1].count, 0);
});
