/**
 * Summary-first activity store.
 *
 * The first screen never waits for full history. It renders from the
 * build-time summaries — career-summary.json, yearly-summary.json and
 * data-manifest.json, all produced and reconciled by the site's own stats
 * engine (scripts/build-data-shards.mjs) — and fetches per-year detail
 * shards (`data/yearly-activities/<scope>/<year>.json`) only when a view
 * actually needs them.
 *
 * Guarantees:
 * - one fetch per year per session (in-flight dedup + ready cache);
 * - timeout on every request; transient failures retried with backoff,
 *   a 404 is terminal (`missing`) and shown, never hidden;
 * - consumers subscribe to an immutable snapshot, so a stale filter never
 *   reads data meant for a previous one;
 * - records keep the original file order: start_date_local descending.
 *
 * This module is deliberately framework-free (no React, no DOM) so the
 * fetch/cache/state machine is unit-testable with plain node:test.
 */
import type { Activity } from '@/utils/utils';

import careerSummaryJson from '../../public/data/career-summary.json';
import yearlySummaryJson from '../../public/data/yearly-summary.json';
import dataManifestJson from '../../public/data/data-manifest.json';
import { currentLocalYear } from '@/utils/runningStats';

export type YearStatus = 'idle' | 'loading' | 'ready' | 'missing' | 'error';

export type YearTotals = {
  count: number;
  distanceKm: number;
  seconds: number;
  paceSecondsPerKm: number | null;
  hrCount: number;
  hrAverage: number | null;
  activeDays: number;
  firstDate: string | null;
  lastDate: string | null;
  longestStreak: number;
  currentStreak: number;
  averageDistanceKm: number | null;
  averageSeconds: number | null;
};

type CareerSummary = {
  schema_version: number;
  site: string;
  scopes: Record<
    string,
    {
      totals: YearTotals;
      dropped: number;
      years: string[];
      ui: {
        terrainCount: number | null;
        idleWatchRuns: number | null;
        geo: { countries: number; provinces: number; cities: number } | null;
      } | null;
      last_activity_date: string | null;
    }
  >;
};

type YearlySummary = {
  schema_version: number;
  site: string;
  scopes: Record<string, Record<string, YearTotals & { year: number }>>;
};

const career = careerSummaryJson as unknown as CareerSummary;
const yearly = yearlySummaryJson as unknown as YearlySummary;
const manifest = dataManifestJson as unknown as {
  schema_version: number;
  site: string;
  source_count: number;
  source_checksum: string;
  reconciled: boolean;
  scopes: Record<
    string,
    { years: string[]; shards: Array<{ year: string; count: number }> }
  >;
};

/** Sites currently ship a single scope named `all` (cycling adds `standard`). */
export const DEFAULT_SCOPE = 'all';

const scopeBlock = manifest.scopes[DEFAULT_SCOPE];
if (!scopeBlock) {
  throw new Error(
    `data-manifest.json has no "${DEFAULT_SCOPE}" scope — rebuild with scripts/build-data-shards.mjs`
  );
}

const TIMEOUT_MS = 15000;
const RETRY_DELAYS_MS = [1500, 4000];

// The current calendar year is part of the scope even before the first run of
// January is synced: otherwise the year rollover waits for the first activity
// instead of flipping on Jan 1. Its shard may not exist yet (see loadYear).
const thisCalendarYear = String(currentLocalYear());
export const scopeYears: readonly string[] = [
  ...new Set([...scopeBlock.years, thisCalendarYear]),
].sort().reverse();
/** Newest year that actually has published records. */
export const latestDataYear: number = Math.max(0, ...scopeBlock.years.map(Number));
export const latestYear: string = scopeYears[0] ?? '';
/** The two years the first screen loads: current calendar year + prior year. */
export const recentYears: readonly string[] = scopeYears.slice(0, 2);

const careerScope = career.scopes[DEFAULT_SCOPE];
const yearlyScope = yearly.scopes[DEFAULT_SCOPE];

/** Engine-reconciled career totals — available with zero network requests. */
export const careerTotals: YearTotals | null = careerScope?.totals ?? null;
export const careerUi = careerScope?.ui ?? null;
/** Contiguous per-year engine totals (missing years are zero-filled rows). */
export const yearPoints: Array<YearTotals & { year: number }> = yearlyScope
  ? Object.values(yearlyScope).sort((a, b) => a.year - b.year)
  : [];

const status = new Map<string, YearStatus>();
const errors = new Map<string, string>();
const records = new Map<string, Activity[]>();
const inFlight = new Map<string, Promise<void>>();
let bootstrapped = false;

const urlFor = (year: string): string => {
  const base = import.meta.env.BASE_URL ?? '/';
  return `${base.endsWith('/') ? base : `${base}/`}data/yearly-activities/${DEFAULT_SCOPE}/${year}.json`;
};

type Snapshot = {
  version: number;
  readyYears: readonly string[];
  loadingYears: readonly string[];
  /** year → human-readable failure; covers both `error` and `missing`. */
  failedYears: Readonly<Record<string, string>>;
  loadedCount: number;
  allReady: boolean;
};

let snapshot: Snapshot = buildSnapshot(0);

function buildSnapshot(version: number): Snapshot {
  const readyYears = scopeYears.filter((year) => status.get(year) === 'ready');
  const loadingYears = scopeYears.filter((year) => status.get(year) === 'loading');
  const failedYears: Record<string, string> = {};
  for (const [year, message] of errors) failedYears[year] = message;
  let loadedCount = 0;
  for (const list of records.values()) loadedCount += list.length;
  return {
    version,
    readyYears,
    loadingYears,
    failedYears,
    loadedCount,
    allReady: readyYears.length === scopeYears.length && scopeYears.length > 0,
  };
}

const listeners = new Set<() => void>();
let version = 0;

const publish = () => {
  snapshot = buildSnapshot(++version);
  listeners.forEach((listener) => listener());
};

export const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const getSnapshot = (): Snapshot => snapshot;

const wait = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

const loadYear = async (year: string, attempt = 0): Promise<void> => {
  try {
    const init = {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      // Detail shards are background work: on a congested mobile connection
      // the map and 3D chunks must win every bandwidth race.
      fetchPriority: 'low',
    };
    const response = await fetch(urlFor(year), init as Parameters<typeof fetch>[1]);
    if (response.status === 404) {
      // A year after the newest published record (the current calendar year
      // on Jan 1) legitimately has no shard yet: 0 runs is the truth, not a
      // data incident. Any other missing shard stays a hard error, no retry.
      if (Number(year) > latestDataYear) {
        records.set(year, []);
        status.set(year, 'ready');
        errors.delete(year);
      } else {
        status.set(year, 'missing');
        errors.set(year, `${year} 年分片不存在（404）`);
      }
      publish();
      return;
    }
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const list = (await response.json()) as Activity[];
    records.set(year, Array.isArray(list) ? list : []);
    status.set(year, 'ready');
    errors.delete(year);
    publish();
  } catch (error) {
    if (attempt < RETRY_DELAYS_MS.length) {
      await wait(RETRY_DELAYS_MS[attempt]);
      // The year may have been marked ready/missing by a parallel path.
      if (status.get(year) === 'ready') return;
      return loadYear(year, attempt + 1);
    }
    status.set(year, 'error');
    errors.set(
      year,
      `${year} 年分片加载失败：${error instanceof Error ? error.message : String(error)}`
    );
    publish();
  }
};

const startYear = (year: string): Promise<void> => {
  if (!/^\d{4}$/.test(year)) return Promise.resolve();
  if (status.get(year) === 'ready') return Promise.resolve();
  const running = inFlight.get(year);
  if (running) return running;
  status.set(year, 'loading');
  publish();
  const request = loadYear(year).finally(() => inFlight.delete(year));
  inFlight.set(year, request);
  return request;
};

/** Only years the manifest actually published; asking for a void year
 *  (e.g. the year before the first record) is a UI question, not a fetch. */
const knownOnly = (years: readonly string[]): string[] =>
  years.filter((year) => scopeYears.includes(year));

/** Load whatever the requested view needs; `'all'` covers every known year. */
export const ensureYears = (need: 'all' | readonly string[]): Promise<void>[] => {
  const targets = need === 'all' ? scopeYears : knownOnly(need);
  return targets
    .filter((year) => status.get(year) !== 'ready')
    .map((year) => startYear(year));
};

/** Re-arms `error`/`missing` years after the user asks for another try. */
export const retryYears = (need: 'all' | readonly string[]): Promise<void>[] => {
  const targets = need === 'all' ? scopeYears : need;
  return targets
    .filter((year) => status.get(year) === 'error' || status.get(year) === 'missing')
    .map((year) => {
      status.delete(year);
      errors.delete(year);
      return startYear(year);
    });
};

/**
 * Boot = the two years the first screen truly needs: the newest one
 * (latest records, current scope) and the year before it (goals comparison).
 * Everything else waits for a real interaction. Idempotent.
 */
export const boot = (): void => {
  if (bootstrapped) return;
  bootstrapped = true;
  ensureYears(recentYears);
};

export const isBootstrapped = (): boolean => bootstrapped;

/** All loaded records, newest first — the original file order. */
export const loadedActivities = (): Activity[] => {
  const merged: Activity[] = [];
  for (const list of records.values()) merged.push(...list);
  merged.sort((a, b) =>
    (b.start_date_local ?? '').localeCompare(a.start_date_local ?? '')
  );
  return merged;
};

export const loadedRecordsFor = (year: string): Activity[] =>
  records.get(year) ?? [];

export const isReadyFor = (need: 'all' | readonly string[]): boolean =>
  // Unknown years have nothing to load: the view renders its empty state.
  knownOnly(need === 'all' ? scopeYears : need).every(
    (year) => status.get(year) === 'ready'
  );

export const sourceCount = manifest.source_count;
