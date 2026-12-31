import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FeatureCollection, LineString } from 'geojson';
import Layout from '@/components/Layout';
import JourneyStats from '@/components/JourneyStats';
// Map library (maplibre-gl) is loaded async as its own chunk, off the critical path.
const RunMap = lazy(() => import('@/components/RunMap'));
import RunTable from '@/components/RunTable';
import TerrainCard from '@/components/TerrainCard';
import RunningDashboard from '@/components/RunningDashboard';
import DayDetail from '@/components/RunningDashboard/DayDetail';
import CareerHeatmap from '@/components/RunningDashboard/CareerHeatmap';
import ProvinceMap from '@/components/RunningDashboard/ProvinceMap';
import TrackWall from '@/components/RunningDashboard/TrackWall';
import ExportableCard from '@/components/RunningDashboard/ExportableCard';
import RunCalendar from '@/components/RunningDashboard/RunCalendar';
import SectionHeader from '@/components/RunningDashboard/SectionHeader';
import TrainingAnalysis from '@/components/RunningDashboard/TrainingAnalysis';
import DeferredYears from '@/components/Deferred';
import useActivities from '@/hooks/useActivities';
import { sceneHashOf } from '@/vert/scenes';
import {
  IViewState,
  filterCityRuns,
  filterTitleRuns,
  filterProvinceRuns,
  geoJsonForRuns,
  getBoundsForGeoData,
  scrollToMap,
  titleForShow,
} from '@/utils/utils';
import {
  buildCalendar,
  buildDataset,
  buildYearSeries,
  computeTotals,
  currentLocalYear,
  extendYearSeries,
  filterRunsByScope,
  formatDistanceKm,
  formatNumber,
  scopeLabel,
  type MetricKey,
  type RunScope,
} from '@/utils/runningStats';
import {
  ensureTracks,
  subscribeTracks,
  trackProgress,
} from '@/utils/tracks';
import { readUrlState, writeUrlState } from '@/utils/urlState';
import styles from '@/components/RunningDashboard/style.module.css';

type QuickFilter = {
  kind: 'city' | 'title' | 'province';
  value: string;
} | null;

const Index = () => {
  const {
    activities,
    allReady,
    readyYears,
    failedYears,
    retryYears,
    ensureYears,
    careerTotals,
    careerUi,
    yearPoints,
    loadedCount,
    totalRecords,
    version,
  } = useActivities();
  const { runs } = useMemo(() => buildDataset(activities), [activities]);

  // A link may address a day, a year or one activity: read it before the
  // first paint so the page opens on what the link talks about.
  const urlState = useMemo(() => readUrlState(), []);
  const deepLinkDate = useMemo(() => {
    if (!urlState.date || !careerTotals) return null;
    // validate against the career span (complete from the summary), not
    // against the shards that happen to be loaded yet
    const { firstDate, lastDate } = careerTotals;
    if (!firstDate || !lastDate) return null;
    return urlState.date >= firstDate && urlState.date <= lastDate
      ? urlState.date
      : null;
  }, [urlState.date, careerTotals]);

  const currentYear = currentLocalYear();
  const latestYearFromSummary = yearPoints.length
    ? yearPoints[yearPoints.length - 1].year
    : null;

  // Open on the current calendar year, not on the newest year with records:
  // on Jan 1 no run exists yet, and defaulting to last year's data was the
  // annual rollover bug. Deep links still take precedence.
  const [selectedYear, setSelectedYear] = useState(() => {
    if (deepLinkDate) return deepLinkDate.slice(0, 4);
    if (urlState.year) return urlState.year;
    return String(currentYear);
  });
  const [selectedMonth, setSelectedMonth] = useState<number | null>(() =>
    deepLinkDate ? Number(deepLinkDate.slice(5, 7)) : null
  );
  const [selectedDate, setSelectedDate] = useState<string | null>(
    () => deepLinkDate
  );
  const [selectedMetric, setSelectedMetric] =
    useState<MetricKey>('distance');
  const [selectedRunId, setSelectedRunId] = useState<number | null>(null);
  const [quickFilter, setQuickFilter] = useState<QuickFilter>(null);
  const scrollOnSelect = useRef(false);
  const deepLinkRunId = urlState.runId;

  const scope: RunScope = useMemo(
    () => ({
      year: selectedYear,
      month: selectedMonth,
      date: selectedDate,
    }),
    [selectedYear, selectedMonth, selectedDate]
  );

  // Which shards the scoped views need. Years arrive via `ensureYears` from
  // the navigation callbacks; while one is missing the scoped cards show a
  // shimmer instead of computing half the answer.
  const scopeNeed: 'all' | readonly string[] =
    quickFilter || scope.year === 'all' ? 'all' : [scope.year];
  const scopeReady =
    scopeNeed === 'all' ? allReady : scopeNeed.every((year) => readyYears.includes(year));

  // A deep link to one activity: the year is not known until the record is
  // found, so keep the URL untouched (never overwrite `?run_id=` with the
  // default year) and restore the selection as soon as it loads. Deep links
  // into unknown years escalate to loading every shard — the visitor asked
  // for this exact record.
  const urlHydrated = useRef(deepLinkRunId === null);
  useEffect(() => {
    if (deepLinkRunId === null || selectedRunId !== null) return;
    const hit = runs.find((run) => run.run_id === deepLinkRunId);
    if (hit) {
      setSelectedRunId(hit.run_id);
      return;
    }
    if (!allReady) ensureYears('all');
  }, [deepLinkRunId, selectedRunId, runs, allReady, ensureYears]);

  const filterNote = quickFilter
    ? `${
        quickFilter.kind === 'city'
          ? '城市'
          : quickFilter.kind === 'province'
            ? '省份'
            : '类型'
      } · ${quickFilter.value}`
    : null;

  // City / run-type shortcuts narrow the whole dashboard, not just the table.
  const baseRuns = useMemo(() => {
    if (!quickFilter) return runs;
    const predicates = {
      city: filterCityRuns,
      title: filterTitleRuns,
      province: filterProvinceRuns,
    };
    const predicate = predicates[quickFilter.kind];
    return runs.filter((run) => predicate(run, quickFilter.value));
  }, [runs, quickFilter]);

  const scopeRuns = useMemo(
    () => filterRunsByScope(baseRuns, scope),
    [baseRuns, scope]
  );

  const scopeTotals = useMemo(() => computeTotals(scopeRuns), [scopeRuns]);
  const selectedRun =
    selectedRunId === null
      ? undefined
      : runs.find((run) => run.run_id === selectedRunId);

  const mapRuns = useMemo(
    () => (selectedRun ? [selectedRun] : scopeRuns),
    [selectedRun, scopeRuns]
  );

  // The bundle carries no geometry: ask for the years this view draws, then
  // rebuild the lines when a batch lands.
  const [tracksToken, setTracksToken] = useState(0);
  useEffect(
    () => subscribeTracks(() => setTracksToken((token) => token + 1)),
    []
  );
  useEffect(() => {
    ensureTracks(mapRuns);
  }, [mapRuns]);

  const tracks = useMemo(
    () => trackProgress(mapRuns),
    [mapRuns, tracksToken]
  );

  const fullGeoData = useMemo(
    () => geoJsonForRuns(mapRuns),
    [mapRuns, tracksToken]
  );
  const [geoData, setGeoData] = useState<FeatureCollection<LineString>>(
    () => fullGeoData
  );

  const bounds = useMemo(
    () => getBoundsForGeoData(fullGeoData),
    [fullGeoData]
  );
  const [viewState, setViewState] = useState<IViewState>({ ...bounds });

  useEffect(() => {
    setViewState({ ...bounds });
  }, [bounds]);

  // Draw large scopes in a few frames so MapLibre never blocks the main thread
  // on a single 2,000-polyline mutation.
  useEffect(() => {
    const features = fullGeoData.features;
    if (features.length <= 240 || selectedRun) {
      setGeoData(fullGeoData);
      return;
    }

    const step = Math.max(1, Math.ceil(features.length / 18));
    let count = step;
    setGeoData({ ...fullGeoData, features: features.slice(0, count) });
    const timer = window.setInterval(() => {
      count += step;
      if (count >= features.length) {
        setGeoData(fullGeoData);
        window.clearInterval(timer);
      } else {
        setGeoData({
          ...fullGeoData,
          features: features.slice(0, count),
        });
      }
    }, 70);

    return () => window.clearInterval(timer);
  }, [fullGeoData, selectedRun]);

  const clearScope = useCallback(() => {
    ensureYears('all');
    setSelectedYear('all');
    setSelectedMonth(null);
    setSelectedDate(null);
    setSelectedRunId(null);
    setQuickFilter(null);
  }, [ensureYears]);

  const selectYear = useCallback(
    (year: string) => {
      if (year === 'all') {
        ensureYears('all');
      } else {
        // The goals card also compares against the previous year.
        const previous = String(Number(year) - 1);
        ensureYears(
          /^\d{4}$/.test(previous) ? [year, previous] : [year]
        );
      }
      setSelectedYear(year);
      setSelectedMonth(null);
      setSelectedDate(null);
      setSelectedRunId(null);
      setQuickFilter(null);
    },
    [ensureYears]
  );

  const selectMonth = useCallback(
    (year: number, month: number) => {
      ensureYears([String(year)]);
      setSelectedYear(String(year));
      setSelectedMonth(month);
      setSelectedDate(null);
      setSelectedRunId(null);
      setQuickFilter(null);
    },
    [ensureYears]
  );

  const selectDate = useCallback(
    (date: string) => {
      if (selectedDate === date) {
        setSelectedDate(null);
        setSelectedRunId(null);
        return;
      }
      ensureYears([date.slice(0, 4)]);
      setSelectedYear(date.slice(0, 4));
      setSelectedMonth(Number(date.slice(5, 7)));
      setSelectedDate(date);
      setSelectedRunId(null);
      setQuickFilter(null);
    },
    [selectedDate, ensureYears]
  );

  const selectRun = useCallback((runId: number | null) => {
    setSelectedRunId(runId);
    if (runId !== null) {
      scrollOnSelect.current = true;
      scrollToMap();
    }
  }, []);

  const selectQuickFilter = useCallback(
    (kind: 'city' | 'title' | 'province', value: string) => {
      ensureYears('all');
      setQuickFilter({ kind, value });
      setSelectedYear('all');
      setSelectedMonth(null);
      setSelectedDate(null);
      setSelectedRunId(null);
      scrollToMap();
    },
    [ensureYears]
  );

  const terrainRef = useRef<HTMLDivElement>(null);

  // Keep the address bar in step with the view, so a copied link shows the
  // same day / year / activity. While a deep-linked activity is still being
  // located the query string is left alone, so refresh keeps working.
  useEffect(() => {
    if (!urlHydrated.current) return;
    writeUrlState({
      date: selectedDate,
      year: selectedDate ? null : selectedYear === 'all' ? null : selectedYear,
      runId: selectedRunId,
    });
  }, [selectedDate, selectedYear, selectedRunId]);
  useEffect(() => {
    if (urlHydrated.current) return;
    if (deepLinkRunId !== null && selectedRunId === null) return;
    urlHydrated.current = true;
  }, [deepLinkRunId, selectedRunId]);

  // A deep link opens the day it talks about: bring the calendar into view.
  useEffect(() => {
    if (!deepLinkDate) return;
    const timer = window.setTimeout(() => {
      document
        .getElementById('calendar')
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 400);
    return () => window.clearTimeout(timer);
  }, [deepLinkDate]);

  // A deep link to one activity opens its terrain, if it has a scene.
  useEffect(() => {
    if (!deepLinkRunId || !selectedRun) return;
    const timer = window.setTimeout(() => {
      terrainRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 600);
    return () => window.clearTimeout(timer);
  }, [deepLinkRunId, selectedRun]);

  // A run with a baked scene opens the 3D card below the map; bring it into
  // view once the map's own scroll has landed.
  useEffect(() => {
    if (!scrollOnSelect.current) return;
    scrollOnSelect.current = false;
    if (!selectedRun || !sceneHashOf(selectedRun.run_id)) return;
    const timer = window.setTimeout(() => {
      terrainRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    }, 260);
    return () => window.clearTimeout(timer);
  }, [selectedRun]);

  const mapTitle = useMemo(() => {
    // While a year's geometry is still on its way the map would otherwise show
    // fewer lines than the scope contains, so say so in the caption.
    const trackNote =
      tracks.wanted === 0 || tracks.present === tracks.wanted
        ? ''
        : tracks.failedBuckets.length > 0
          ? ` · ${formatNumber(tracks.failedBuckets.length)} 个年份的轨迹加载失败`
          : ` · 轨迹加载中 ${formatNumber(tracks.present)}/${formatNumber(tracks.wanted)}`;
    if (selectedRun) return `${titleForShow(selectedRun)}${trackNote}`;
    const label = filterNote ?? scopeLabel(scope);
    if (!scopeRuns.length) return `${label} · 无记录`;
    return `${label} · ${formatNumber(scopeRuns.length)} 次 · ${formatDistanceKm(
      scopeTotals.distanceKm
    )} km${trackNote}`;
  }, [selectedRun, filterNote, scope, scopeRuns, scopeTotals.distanceKm, tracks]);

  // Unfiltered, the year series is the engine's build-time yearly summary —
  // identical to buildYearSeries (proven by the shard reconciliation gate),
  // available before any detail shard arrives. A quick filter narrows to a
  // subset the summary cannot express, so compute from the loaded records
  // (quick filters only become reachable once everything is loaded).
  const yearSeries = useMemo(
    () =>
      quickFilter
        ? buildYearSeries(baseRuns, currentYear)
        : extendYearSeries(yearPoints, currentYear),
    [quickFilter, baseRuns, yearPoints, currentYear]
  );
  const latestYear = Math.max(currentYear, latestYearFromSummary ?? 0);
  const calendarYear = selectedDate
    ? Number(selectedDate.slice(0, 4))
    : selectedMonth
      ? Number(selectedYear)
      : selectedYear !== 'all'
        ? Number(selectedYear)
        : latestYear;
  const dayRuns = useMemo(
    () =>
      selectedDate
        ? scopeRuns.filter((run) => run.date === selectedDate)
        : [],
    [scopeRuns, selectedDate]
  );
  const minYear = yearSeries.length ? yearSeries[0].year : calendarYear;
  const maxYear = latestYear;

  const failedCount = Object.keys(failedYears).length;

  return (
    <Layout>
      {failedCount > 0 ? (
        <div className="card" role="alert" style={{ margin: '12px 0', padding: '10px 14px' }}>
          <span style={{ fontSize: 13 }}>
            部分年份明细加载失败（{failedCount} 个）：
            {Object.values(failedYears).slice(0, 2).join('；')}
            {failedCount > 2 ? ' 等' : ''}
          </span>
          <button
            type="button"
            onClick={() => retryYears('all')}
            style={{ marginLeft: 10, fontSize: 12, cursor: 'pointer' }}
          >
            重试全部
          </button>
        </div>
      ) : null}

      <RunningDashboard
        runs={runs}
        scopeRuns={scopeRuns}
        scope={scope}
        filterNote={filterNote}
        selectedMetric={selectedMetric}
        onSelectYear={selectYear}
        onSelectMonth={selectMonth}
        onSelectMetric={setSelectedMetric}
        onClearScope={clearScope}
        loading={!scopeReady}
        yearSeries={yearSeries}
        career={{
          totals: careerTotals,
          ui: careerUi,
          loaded: loadedCount,
          total: totalRecords,
          version,
        }}
      />

      <section id="journey" className={styles.section}>
        <DeferredYears need="all" minHeight={420} label="行程足迹">
          <JourneyStats
            changeCity={(city) => selectQuickFilter('city', city)}
            changeTitle={(title) => selectQuickFilter('title', title)}
            onViewRun={selectRun}
          />
        </DeferredYears>
      </section>

      <section id="provinces" className={styles.section}>
        <DeferredYears need="all" minHeight={520} label="省级足迹">
          <ExportableCard filename="provinces">
            <ProvinceMap
              runs={baseRuns}
              activeProvince={
                quickFilter?.kind === 'province' ? quickFilter.value : null
              }
              onSelectProvince={(province) =>
                selectQuickFilter('province', province)
              }
              onClearProvince={clearScope}
            />
          </ExportableCard>
        </DeferredYears>
      </section>

      <section id="wall" className={styles.section}>
        <DeferredYears need="all" minHeight={520} label="轨迹墙">
          <ExportableCard filename="trackwall">
            <TrackWall runs={runs} onSelectRun={selectRun} />
          </ExportableCard>
        </DeferredYears>
      </section>

      <section id="training" className={styles.section}>
        <SectionHeader index="05" kicker="TRAINING ANALYSIS" title="训练分析">
          <span className={styles.scopePill}>
            {filterNote ?? scopeLabel(scope)}
          </span>
        </SectionHeader>

        <DeferredYears need={scopeNeed} minHeight={420} label="训练分析">
          <TrainingAnalysis
            runs={scopeRuns}
            scopeLabel={filterNote ?? scopeLabel(scope)}
          />
        </DeferredYears>
      </section>

      <section id="explore" className={styles.section}>
        <SectionHeader
          index="06"
          kicker="ACTIVITY EXPLORER"
          title="地图与全部记录"
        >
          <span className={styles.scopePill}>
            {filterNote ?? scopeLabel(scope)}
          </span>
        </SectionHeader>

        {/* The map card only mounts once this section is near the viewport,
            which also defers the maplibre chunk; once someone is here, all
            history prefetches so the city / type filters list everything. */}
        <DeferredYears
          need={scopeNeed}
          prefetch="all"
          minHeight={480}
          label="地图与记录"
        >
          <div className="space-y-4">
            <div className="card overflow-hidden">
              <Suspense
                fallback={
                  <div
                    aria-busy="true"
                    aria-label="地图加载中"
                    style={{
                      height: 'clamp(360px, 48vw, 600px)',
                      background: 'var(--border, #1e293b)',
                    }}
                  />
                }
              >
                <RunMap
                  title={mapTitle}
                  viewState={viewState}
                  geoData={geoData}
                  setViewState={setViewState}
                  changeYear={(year) =>
                    selectYear(year === 'Total' ? 'all' : year)
                  }
                  thisYear={selectedYear === 'all' ? 'Total' : selectedYear}
                />
              </Suspense>
            </div>

            <div ref={terrainRef} className="scroll-mt-20">
              {selectedRun ? (
                <TerrainCard run={selectedRun} onClose={() => selectRun(null)} />
              ) : null}
            </div>

            <div className="card p-4 lg:p-6">
              <RunTable
                runs={scopeRuns}
                selectedRunId={selectedRunId}
                onSelectRun={selectRun}
                onClearScope={clearScope}
              />
            </div>
          </div>
        </DeferredYears>
      </section>

      <section id="heatmap" className={styles.section}>
        <DeferredYears need="all" minHeight={360} label="贡献热力图">
          <ExportableCard filename="heatmap">
            <CareerHeatmap
              runs={baseRuns}
              year={calendarYear}
              minYear={minYear}
              maxYear={maxYear}
              onSelectYear={selectYear}
              onSelectDate={selectDate}
            />
          </ExportableCard>
        </DeferredYears>
      </section>

      <section id="calendar" className={styles.section}>
        <div className="card p-4 lg:p-6">
          <DeferredYears
            need={[String(calendarYear)]}
            minHeight={320}
            label={`${calendarYear} 年日历`}
          >
            <RunCalendar
              calendar={buildCalendar(baseRuns, calendarYear)}
              selectedMonth={selectedMonth}
              selectedDate={selectedDate}
              minYear={minYear}
              maxYear={maxYear}
              onSelectMonth={selectMonth}
              onSelectDate={selectDate}
              onSelectYear={selectYear}
            />
            {selectedDate && dayRuns.length ? (
              <DayDetail
                date={selectedDate}
                runs={dayRuns}
                selectedRunId={selectedRunId}
                onSelectRun={selectRun}
                onClose={() => selectDate(selectedDate)}
              />
            ) : null}
          </DeferredYears>
        </div>
      </section>

    </Layout>
  );
};

export default Index;
