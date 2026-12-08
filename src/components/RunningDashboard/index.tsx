import { useMemo } from 'react';
import Profile from './Profile';
import CoreMetrics from './CoreMetrics';
import GoalsCard from './GoalsCard';
import ExportableCard from './ExportableCard';
import YearTrend from './YearTrend';
import {
  computeTotals,
  countIdleWatchRuns,
  countWithTerrain,
  formatDateCN,
  formatNumber,
  scopeLabel,
  type MetricKey,
  type RunRecord,
  type RunScope,
  type Totals,
  type YearPoint,
} from '@/utils/runningStats';
import type { YearTotals } from '@/utils/activityStore';
import styles from './style.module.css';

type CareerScalars = {
  totals: YearTotals | null;
  ui: {
    terrainCount: number | null;
    idleWatchRuns: number | null;
    geo: { countries: number; provinces: number; cities: number } | null;
  } | null;
  loaded: number;
  total: number;
  version: number;
};

interface IRunningDashboardProps {
  runs: RunRecord[];
  scopeRuns: RunRecord[];
  scope: RunScope;
  filterNote: string | null;
  selectedMetric: MetricKey;
  onSelectYear: (_year: string) => void;
  onSelectMonth: (_year: number, _month: number) => void;
  onSelectMetric: (_metric: MetricKey) => void;
  onClearScope: () => void;
  /** True while the selected scope's year shard is still downloading. */
  loading?: boolean;
  /** Build-time engine scalars: complete before any shard arrives. */
  career?: CareerScalars;
  /** Engine yearly totals (summary-first) or narrowed by an active quick filter. */
  yearSeries: YearPoint[];
}

const RunningDashboard = ({
  runs,
  scopeRuns,
  scope,
  filterNote,
  selectedMetric,
  onSelectYear,
  onSelectMonth,
  onSelectMetric,
  onClearScope,
  loading = false,
  career,
  yearSeries,
}: IRunningDashboardProps) => {
  // Career-level numbers come from the reconciled build-time summary when
  // available; computing them from loaded shards is only the fallback path,
  // and never renders half-history to the user.
  const careerTotals = career?.totals ?? computeTotals(runs);
  const terrainRuns =
    career?.ui?.terrainCount ?? countWithTerrain(runs);
  const suspiciousLongRuns =
    career?.ui?.idleWatchRuns ?? countIdleWatchRuns(runs);
  const footprint = career?.ui?.geo ?? null;
  const scopeTotals = useMemo(() => computeTotals(scopeRuns), [scopeRuns]);
  const filtering =
    scope.year !== 'all' ||
    scope.month !== null ||
    scope.date !== null ||
    Boolean(filterNote);

  const scopeText = filterNote ?? scopeLabel(scope);

  // The watch never reported a climb. The baked 3D terrain does: every scene
  // carries the route's elevation, so the climb can be recovered for the runs
  // that have one. Say how many, and do not pretend the rest are flat.
  const terrainNote = useMemo(() => {
    if (!terrainRuns) {
      return `设备未提供爬升字段（0 / ${formatNumber(
        careerTotals.count
      )} 条），因此不展示累计爬升，核心指标用平均配速替代。`;
    }
    const share = careerTotals.count
      ? Math.round((terrainRuns / careerTotals.count) * 100)
      : 0;
    return `设备未原生上报爬升，但已通过 ${formatNumber(
      terrainRuns
    )} / ${formatNumber(careerTotals.count)} 条（${share}%）预烘焙 3D 地形恢复了可信爬升数据；未烘焙的记录仍显示为「—」，不按 0 计入。`;
  }, [careerTotals.count, terrainRuns]);

  const dataLoading = (variant: 'metrics' | 'goals') => (
    <div
      className={`${styles.skeletonCard} ${
        variant === 'goals' ? styles.skeletonGoals : styles.skeletonMetrics
      }`}
      aria-busy="true"
      aria-label="当年数据加载中"
    />
  );

  return (
    <div className={styles.dashboard}>
      <Profile totals={careerTotals as Totals} footprint={footprint} />

      <nav className={styles.scopeBar} aria-label="当前筛选范围">
        <span className={styles.scopeCaption}>当前范围</span>
        {filtering ? (
          <button
            type="button"
            className={styles.scopeLink}
            onClick={onClearScope}
          >
            全部历史
          </button>
        ) : (
          <span className={styles.scopeCurrent} aria-current="true">
            全部历史
          </span>
        )}

        {scope.year !== 'all' ? (
          <>
            <span className={styles.scopeSep}>/</span>
            {scope.month || scope.date ? (
              <button
                type="button"
                className={styles.scopeLink}
                onClick={() => onSelectYear(scope.year)}
              >
                {scope.year} 年
              </button>
            ) : (
              <span className={styles.scopeCurrent} aria-current="true">
                {scope.year} 年
              </span>
            )}
          </>
        ) : null}

        {scope.month ? (
          <>
            <span className={styles.scopeSep}>/</span>
            {scope.date ? (
              <button
                type="button"
                className={styles.scopeLink}
                onClick={() =>
                  onSelectMonth(Number(scope.year), scope.month as number)
                }
              >
                {scope.month} 月
              </button>
            ) : (
              <span className={styles.scopeCurrent} aria-current="true">
                {scope.month} 月
              </span>
            )}
          </>
        ) : null}

        {scope.date ? (
          <>
            <span className={styles.scopeSep}>/</span>
            <span className={styles.scopeCurrent} aria-current="date">
              {formatDateCN(scope.date)}
            </span>
          </>
        ) : null}

        {filterNote ? (
          <span className={styles.scopeChip}>{filterNote}</span>
        ) : null}

        {filtering ? (
          <button
            type="button"
            className={styles.scopeClear}
            onClick={onClearScope}
          >
            清除筛选 ×
          </button>
        ) : null}
      </nav>

      {loading ? (
        dataLoading('metrics')
      ) : (
        <CoreMetrics totals={scopeTotals} scope={scopeText} />
      )}

      {loading ? (
        dataLoading('goals')
      ) : (
        <ExportableCard filename="goals" bare>
          <GoalsCard
            runs={runs}
            year={
              scope.year === 'all'
                ? yearSeries.length
                  ? yearSeries[yearSeries.length - 1].year
                  : null
                : Number(scope.year)
            }
          />
        </ExportableCard>
      )}

      <YearTrend
        series={yearSeries}
        metric={selectedMetric}
        selectedYear={scope.year}
        onSelectMetric={onSelectMetric}
        onSelectYear={onSelectYear}
      />

      <details className={styles.dataNotes}>
        <summary>数据说明</summary>
        <p>
          本页只统计跑步记录：{formatNumber(careerTotals.count)} 条，来自{' '}
          {careerTotals.firstDate} 至 {careerTotals.lastDate}
          。原始数据按 run_id 去重，缺失值显示为「—」，不以 0
          代替；骑行、徒步与健康数据不混入。{terrainNote}
        </p>
        <p>
          心率仅 {formatNumber(careerTotals.hrCount)} /{' '}
          {formatNumber(runs.length)} 条记录包含（
          {careerTotals.count
            ? Math.round(
                (careerTotals.hrCount / careerTotals.count) * 100
              )
            : 0}
          %，2022 年起），心率均值只代表有心率的样本，不代表 2015–2021
          年。另有 {suspiciousLongRuns} 条时长超过 4 小时且均速低于 6
          km/h 的疑似忘关表记录，保留在总量中、未做删改，解读配速与时长时需留意。
        </p>
      </details>
    </div>
  );
};

export default RunningDashboard;
