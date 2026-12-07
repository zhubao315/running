import { useMemo } from 'react';
import SectionHeader from './SectionHeader';
import { goalForYear } from '@/config/goals';
import {
  computeGoalProgress,
  formatDistanceKm,
  formatNumber,
  type RunRecord,
} from '@/utils/runningStats';
import styles from './style.module.css';

interface IGoalsCardProps {
  /**
   * Full career runs. A yearly goal is a fact about the year, so city and
   * run-type quick filters never narrow it — the card always tells the truth
   * about where the year stands.
   */
  runs: RunRecord[];
  year: number | null;
}

// Weekly pace-needed figures read better as whole kilometres; sub-km
// precision there is noise, not information.
const goalKm = (km: number): string => Math.round(km).toLocaleString('en-US');

const GoalsCard = ({ runs, year }: IGoalsCardProps) => {
  const goal = year === null ? null : goalForYear(year);
  const progress = useMemo(
    () =>
      goal && year !== null ? computeGoalProgress(runs, year, goal) : null,
    [runs, goal, year]
  );

  if (!goal || !progress) return null;

  const quarter = Math.min(
    4,
    Math.ceil(Number(progress.asOfDate.slice(5, 7)) / 3)
  );
  const theme = goal.themes?.[quarter - 1];
  const baseHit = progress.ytdKm >= progress.baseKm;
  const stretchHit = progress.ytdKm >= progress.stretchKm;

  const bars = [
    { label: '基础目标', target: progress.baseKm, markerKm: null as number | null },
    {
      label: '奋斗目标',
      target: progress.stretchKm,
      markerKm: progress.baseKm as number | null,
    },
  ];

  let status: string;
  if (progress.complete) {
    status = `全年收官 ${formatDistanceKm(progress.ytdKm)} km · 基础目标${
      baseHit ? '达成' : '未达成'
    } · 奋斗目标${stretchHit ? '达成' : '未达成'}`;
  } else if (stretchHit) {
    status = `两项均已达成 · 已超出奋斗目标 ${formatDistanceKm(
      progress.ytdKm - progress.stretchKm
    )} km`;
  } else {
    const parts: string[] = [];
    if (progress.projectedKm !== null)
      parts.push(`按当前节奏全年预计 ${formatDistanceKm(progress.projectedKm)} km`);
    if (!baseHit)
      parts.push(`距基础目标还差 ${goalKm(progress.remainingBaseKm)} km`);
    if (!stretchHit && progress.remainingWeeks > 0)
      parts.push(
        `距奋斗目标还差 ${goalKm(
          progress.remainingStretchKm
        )} km（剩 ${progress.remainingWeeks} 周，约 ${goalKm(
          progress.remainingStretchKm / progress.remainingWeeks
        )} km/周）`
      );
    status = parts.join('，');
  }

  return (
    <section className={styles.goals} aria-label={`${progress.year} 年度目标`}>
      <SectionHeader title="年度目标">
        <span className={styles.scopePill}>{progress.year}</span>
        {theme && !progress.complete ? (
          <span className={styles.goalTheme}>
            Q{quarter} · {theme}
          </span>
        ) : null}
      </SectionHeader>

      <div className={styles.goalGrid}>
        {bars.map((bar) => {
          const ratio = bar.target ? progress.ytdKm / bar.target : 0;
          const hit = ratio >= 1;
          return (
            <article key={bar.label} className={styles.goalCard}>
              <div className={styles.goalHead}>
                <span className={styles.metricLabel}>
                  {bar.label} {formatNumber(bar.target)} km
                </span>
                <span className={styles.goalPct}>
                  {Math.round(ratio * 100)}%
                </span>
              </div>
              <div
                className={styles.goalTrack}
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={bar.target}
                aria-valuenow={Math.round(progress.ytdKm)}
                aria-label={`${bar.label}已完成 ${Math.round(ratio * 100)}%`}
              >
                <i
                  className={styles.goalFill}
                  style={{ width: `${Math.min(ratio, 1) * 100}%` }}
                />
                {bar.markerKm && bar.markerKm < bar.target ? (
                  <i
                    className={styles.goalMark}
                    style={{ left: `${(bar.markerKm / bar.target) * 100}%` }}
                  />
                ) : null}
              </div>
              <p className={styles.metricSub}>
                {formatDistanceKm(progress.ytdKm)} / {formatNumber(bar.target)}{' '}
                km{hit ? ' · 已达成' : ''}
              </p>
            </article>
          );
        })}
      </div>

      <p className={styles.goalStatus}>{status}</p>
      <p className={styles.goalMeta}>
        时间进度 {Math.round(progress.timePct * 100)}% ·{' '}
        {progress.activeDays} 个跑步日 / {formatNumber(progress.count)} 次 ·{' '}
        去年同期{' '}
        {progress.samePeriodLastYearKm === null
          ? '—'
          : `${formatDistanceKm(progress.samePeriodLastYearKm)} km`}
      </p>
    </section>
  );
};

export default GoalsCard;
