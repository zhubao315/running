/**
 * activityStore unit tests — the fetch/cache/state machine, no DOM.
 *
 * The store loads year shards from `${BASE_URL}data/yearly-activities/all/…`
 * with in-flight dedup, one cache entry per year, retries on transient
 * errors and a terminal `missing` state on 404. Tests drive `globalThis.fetch`
 * with real timers (retry backoff 1.5 s / 4 s, so the slow cases are slow).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

// Same loader as build-data-shards: the store compiles with the app's own
// aliases (TS + @/), so tests exercise the shipped module, not a copy.
const server = await createServer({
  root: process.cwd(),
  server: { middlewareMode: true },
  appType: 'custom',
  logLevel: 'error',
});
let store;
try {
  store = await server.ssrLoadModule('/src/utils/activityStore.ts');
} finally {
  await server.close();
}

const {
  ensureYears,
  retryYears,
  boot,
  isBootstrapped,
  subscribe,
  getSnapshot,
  loadedActivities,
  isReadyFor,
  latestYear,
  recentYears,
  scopeYears,
  yearPoints,
  careerTotals,
  careerUi,
  sourceCount,
} = store;

const yearOf = (url) => /(\d{4})\.json$/.exec(url)[1];
const yearUrl = (year) => `/data/yearly-activities/all/${year}.json`;

const installFetch = (t, handler) => {
  const original = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init) => {
    const key = String(url);
    calls.push({ url: key, signal: init?.signal });
    return handler(key, calls.filter((c) => c.url === key).length);
  };
  t.after(() => {
    globalThis.fetch = original;
  });
  return calls;
};

const jsonResponse = (body, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
});

test('summaries are complete with zero network activity', () => {
  assert.ok(scopeYears.length >= 12, 'manifest lists every year');
  assert.equal(scopeYears[0], latestYear);
  assert.ok(yearPoints.length >= scopeYears.length);
  assert.deepEqual([...recentYears], scopeYears.slice(0, 2));
  // career totals come from the build-time summary, so they exist before fetch
  assert.ok(careerTotals.count > 1000 && careerTotals.count <= sourceCount);
  assert.ok(careerTotals.firstDate && careerTotals.lastDate);
  assert.ok(careerUi.terrainCount > 1000);
});

test('boot fetches exactly the newest two years, deduplicated', async (t) => {
  const calls = installFetch(t, (url) =>
    jsonResponse([
      {
        run_id: 1,
        start_date_local: `${yearOf(url)}-06-01 08:00:00`,
        distance: 10000,
      },
    ])
  );
  boot();
  boot(); // idempotent
  await Promise.all(ensureYears(recentYears)); // joins the in-flight requests
  assert.deepEqual(
    calls.map((c) => c.url).sort(),
    [...recentYears].map(yearUrl).sort()
  );
  assert.equal(isBootstrapped(), true);
});

test('same year is fetched once per session, later ensures are no-ops', async (t) => {
  const year = scopeYears[3];
  const calls = installFetch(t, () => jsonResponse([]));
  await Promise.all(ensureYears([year]));
  await Promise.all(ensureYears([year]));
  assert.equal(calls.length, 1);
  assert.ok(isReadyFor([year]));
  assert.ok(getSnapshot().readyYears.includes(year));
});

test('transient failures retry with backoff and succeed', async (t) => {
  const year = scopeYears[4];
  const calls = installFetch(t, (url, n) =>
    n === 1 ? jsonResponse({}, 500) : jsonResponse([])
  );
  await Promise.all(ensureYears([year]));
  assert.ok(calls.length >= 2, `expected a retry, got ${calls.length} calls`);
  assert.ok(isReadyFor([year]));
});

test('404 is terminal: no retry storm, surfaced as missing', async (t) => {
  const year = scopeYears[5];
  const calls = installFetch(t, () => jsonResponse({}, 404));
  await Promise.all(ensureYears([year]));
  await new Promise((resolve) => setTimeout(resolve, 1600)); // retries WOULD fire here
  assert.equal(calls.length, 1, '404 must not auto-retry');
  assert.match(getSnapshot().failedYears[year], /404/);
  assert.ok(!isReadyFor([year]));

  // explicit retry re-arms it
  await Promise.all(retryYears([year]));
  assert.ok(calls.length > 1);
});

test('every request carries a timeout signal', async (t) => {
  const year = scopeYears[6];
  const calls = installFetch(t, () => jsonResponse([]));
  await Promise.all(ensureYears([year]));
  assert.ok(calls.length >= 1);
  assert.ok(calls.every((c) => c.signal !== undefined && c.signal !== null));
});

test('loaded activities keep start_date_local descending across shards', async (t) => {
  const years = scopeYears.slice(0, 5);
  installFetch(t, (url) =>
    jsonResponse([
      {
        run_id: Number(yearOf(url)) * 100,
        start_date_local: `${yearOf(url)}-03-01 08:00:00`,
        distance: 10000,
      },
      {
        run_id: Number(yearOf(url)) * 100 + 1,
        start_date_local: `${yearOf(url)}-09-01 08:00:00`,
        distance: 12000,
      },
    ])
  );
  await Promise.all(ensureYears(years));
  const dates = loadedActivities().map((run) => run.start_date_local);
  assert.deepEqual(dates, [...dates].sort().reverse());
});

test('snapshot is immutable and versioned for stale-view protection', async (t) => {
  installFetch(t, () => jsonResponse([]));
  const before = getSnapshot();
  const seen = [];
  const off = subscribe(() => seen.push(getSnapshot()));
  await Promise.all(ensureYears([scopeYears[7]]));
  off();
  assert.ok(before.version < getSnapshot().version);
  assert.ok(seen.length >= 1);
  assert.notEqual(before, getSnapshot(), 'publish builds a new snapshot object');
});
