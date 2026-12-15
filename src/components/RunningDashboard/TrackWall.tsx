import { useEffect, useMemo, useState } from 'react';
import SectionHeader from './SectionHeader';
import { formatDistanceKm } from '@/utils/runningStats';
import { pathForRun, type Activity, type Coordinate } from '@/utils/utils';
import { ensureTracks, subscribeTracks, trackProgress } from '@/utils/tracks';
import styles from './style.module.css';

interface ITrackWallProps {
  /** Career records; the wall filters by its own year tab. */
  runs: Activity[];
  onSelectRun: (_runId: number) => void;
}

/** Keep each card's DOM sane: long ultra routes are thinned to this many points. */
const MAX_POINTS = 300;

/**
 * One route drawn into a 0 0 100 100 box, uniform scale so nothing is
 * stretched: both axes share the larger span and the artwork is centred.
 */
const cardPath = (coords: Coordinate[]): string => {
  if (coords.length < 2) return '';
  const step = Math.max(1, Math.floor(coords.length / MAX_POINTS));
  const kept: Coordinate[] = [];
  for (let i = 0; i < coords.length; i += step) kept.push(coords[i]);
  if (kept[kept.length - 1] !== coords[coords.length - 1]) {
    kept.push(coords[coords.length - 1]);
  }

  const centerLat = kept.reduce((sum, c) => sum + c[1], 0) / kept.length;
  const lonScale = Math.cos((centerLat * Math.PI) / 180);
  const xs = kept.map((c) => c[0] * lonScale);
  const ys = kept.map((c) => c[1]);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const span = Math.max(maxX - minX, maxY - minY) || 1;
  const offsetX = (span - (maxX - minX)) / 2;
  const offsetY = (span - (maxY - minY)) / 2;

  return kept
    .map((_, index) => {
      const x = (((xs[index] - minX + offsetX) / span) * 92 + 4).toFixed(1);
      const y = (96 - ((ys[index] - minY + offsetY) / span) * 92).toFixed(1);
      return `${index ? 'L' : 'M'}${x} ${y}`;
    })
    .join('');
};

const TrackWall = ({ runs, onSelectRun }: ITrackWallProps) => {
  const years = useMemo(() => {
    const set = new Set<number>();
    runs.forEach((run) => set.add(Number(run.start_date_local.slice(0, 4))));
    return [...set].sort((a, b) => b - a);
  }, [runs]);
  const [year, setYear] = useState<number | null>(years[0] ?? null);
  const [tick, setTick] = useState(0);

  useEffect(() => subscribeTracks(() => setTick((t) => t + 1)), []);

  const wallRuns = useMemo(() => {
    if (year === null) return [];
    const label = String(year);
    return runs
      .filter((run) => run.start_date_local.slice(0, 4) === label)
      .sort((a, b) => a.start_date_local.localeCompare(b.start_date_local));
  }, [runs, year]);

  useEffect(() => {
    ensureTracks(wallRuns);
  }, [wallRuns]);

  // tick is the subscribeTracks counter: both memos re-run as geometry lands
  const progress = useMemo(() => trackProgress(wallRuns), [wallRuns, tick]);

  const cards = useMemo(
    () =>
      wallRuns.map((run) => ({
        run,
        path: cardPath(pathForRun(run)),
      })),
    [wallRuns, tick]
  );

  return (
    <>
      <SectionHeader title="轨迹墙" />
      <div className={styles.wallYears} role="tablist" aria-label="轨迹墙年份">
        {years.map((y) => (
          <button
            key={y}
            type="button"
            role="tab"
            aria-selected={year === y}
            className={`${styles.wallTab} ${year === y ? styles.wallTabOn : ''}`}
            onClick={() => setYear(y)}
          >
            {y}
          </button>
        ))}
      </div>

      <p className={styles.wallNote}>
        {progress.wanted
          ? `${progress.present} / ${progress.wanted} 条轨迹已绘制${
              progress.failedBuckets.length ? '（部分年份加载失败）' : ''
            }；其余记录没有 GPS 轨迹。点击轨迹跳转地图与地形。`
          : '该年份没有带 GPS 轨迹的记录。'}
      </p>

      <div className={styles.wallGrid}>
        {cards.map(({ run, path }) => (
          <button
            key={run.run_id}
            type="button"
            className={`${styles.wallCard} ${path ? '' : styles.wallCardEmpty}`}
            onClick={() => onSelectRun(run.run_id)}
            /* a11y 2026-12-15：无轨迹卡的可见文本拼接（"无 GPS04-14"）无法被任何 aria-label
               包含（axe 复扫实证）；空卡改用 name-from-contents，有轨迹卡保留描述性标签 */
            aria-label={
              path
                ? `${run.start_date_local.slice(5, 10)} · ${run.start_date_local.slice(0, 10)} · ${formatDistanceKm(
                    run.distance / 1000
                  )} km`
                : undefined
            }
          >
            {path ? (
              <svg viewBox="0 0 100 100" className={styles.wallSvg}>
                <path d={path} className={styles.wallPath} />
              </svg>
            ) : (
              <span className={styles.wallEmptyLabel}>无 GPS</span>
            )}
            <span className={styles.wallDate}>
              {run.start_date_local.slice(5, 10)}
            </span>
          </button>
        ))}
      </div>
    </>
  );
};

export default TrackWall;
