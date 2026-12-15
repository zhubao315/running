import { useEffect, useMemo, useState } from 'react';
import SectionHeader from './SectionHeader';
import {
  buildDayMap,
  calendarLevel,
  formatDistanceKm,
  type DayStat,
  type RunRecord,
} from '@/utils/runningStats';
import styles from './style.module.css';

interface ICareerHeatmapProps {
  /** Respects the city / run-type quick filters, like the calendar does. */
  runs: RunRecord[];
  year: number;
  minYear: number;
  maxYear: number;
  onSelectYear: (_year: string) => void;
  onSelectDate: (_date: string) => void;
}

interface HeatDay {
  date: string;
  km: number;
  count: number;
}

const MONTHS = [
  '一',
  '二',
  '三',
  '四',
  '五',
  '六',
  '七',
  '八',
  '九',
  '十',
  '十一',
  '十二',
];

const isLeap = (year: number): boolean =>
  (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;

/** Monday-first, GitHub-style: weeks are columns, never partial. */
const buildWeeks = (
  year: number,
  dayMap: Map<string, DayStat>
): HeatDay[][] => {
  const jan1 = Date.UTC(year, 0, 1);
  const lead = (new Date(jan1).getUTCDay() + 6) % 7;
  const days = isLeap(year) ? 366 : 365;
  const cell = (offset: number): HeatDay => {
    const date = new Date(jan1 + offset * 86400000).toISOString().slice(0, 10);
    const stat = dayMap.get(date);
    return { date, km: stat?.distanceKm ?? 0, count: stat?.count ?? 0 };
  };

  const weeks: HeatDay[][] = [];
  let week: HeatDay[] = [];
  for (let offset = -lead; offset < days; offset += 1) {
    if (offset < 0) week.push({ date: '', km: 0, count: 0 });
    else week.push(cell(offset));
    if (week.length === 7) {
      weeks.push(week);
      week = [];
    }
  }
  while (week.length) {
    week.push({ date: '', km: 0, count: 0 });
    if (week.length === 7) {
      weeks.push(week);
      week = [];
    }
  }
  return weeks;
};

/** Month label per week column, first month seen, never two neighbours. */
const buildMonthLabels = (weeks: HeatDay[][]): string[] => {
  // Dense on purpose: CSS grid auto-places children, so holes would pack
  // every label into the first columns instead of their week.
  const labels: string[] = weeks.map(() => '');
  let lastMonth = -1;
  let lastLabelAt = -9;
  weeks.forEach((week, index) => {
    const first = week.find((day) => day.date);
    if (!first) return;
    const month = Number(first.date.slice(5, 7)) - 1;
    if (month !== lastMonth && index - lastLabelAt >= 4) {
      labels[index] = MONTHS[month];
      lastMonth = month;
      lastLabelAt = index;
    }
  });
  return labels;
};

const levelClass = (km: number): string => {
  const level = calendarLevel(km);
  return level ? styles[`heatL${level}`] : '';
};

const CareerHeatmap = ({
  runs,
  year,
  minYear,
  maxYear,
  onSelectYear,
  onSelectDate,
}: ICareerHeatmapProps) => {
  const [allYears, setAllYears] = useState(false);
  const [viewYear, setViewYear] = useState(year);
  useEffect(() => setViewYear(year), [year]);

  // "Today" is pinned to the data's timezone (Asia/Shanghai), matching how
  // records bucket by start_date_local rather than the visitor's clock.
  const today = useMemo(
    () =>
      new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(
        new Date()
      ),
    []
  );

  const dayMap = useMemo(() => buildDayMap(runs), [runs]);
  const weeks = useMemo(
    () => buildWeeks(viewYear, dayMap),
    [viewYear, dayMap]
  );
  const monthLabels = useMemo(() => buildMonthLabels(weeks), [weeks]);

  const yearStats = useMemo(() => {
    let km = 0;
    let days = 0;
    let bestKm = 0;
    dayMap.forEach((stat) => {
      if (stat.date.slice(0, 4) !== String(viewYear)) return;
      km += stat.distanceKm;
      days += 1;
      if (stat.distanceKm > bestKm) bestKm = stat.distanceKm;
    });
    return { km, days, bestKm };
  }, [dayMap, viewYear]);

  const navTo = (next: number) => {
    setViewYear(next);
    onSelectYear(String(next));
  };

  const allYearsList = useMemo(() => {
    const list = [];
    for (let y = minYear; y <= maxYear; y += 1) list.push(y);
    return list;
  }, [minYear, maxYear]);

  return (
    <>
      <SectionHeader title="贡献热力图">
        {allYears ? null : (
          <span className={styles.heatNav}>
            <button
              type="button"
              className={styles.heatNavBtn}
              onClick={() => navTo(viewYear - 1)}
              disabled={viewYear <= minYear}
              aria-label="上一年"
            >
              ‹
            </button>
            <span className={styles.scopePill}>{viewYear}</span>
            <button
              type="button"
              className={styles.heatNavBtn}
              onClick={() => navTo(viewYear + 1)}
              disabled={viewYear >= maxYear}
              aria-label="下一年"
            >
              ›
            </button>
          </span>
        )}
        <button
          type="button"
          className={`${styles.heatNavBtn} ${
            allYears ? styles.heatNavOn : ''
          }`}
          aria-pressed={allYears}
          onClick={() => setAllYears(!allYears)}
        >
          全部年份
        </button>
      </SectionHeader>

      {allYears ? (
        <div className={styles.heatScroll}>
          <div className={styles.heatYears}>
            {allYearsList.map((y) => {
              const yWeeks = buildWeeks(y, dayMap);
              return (
                <div key={y} className={styles.heatYearRow}>
                  <button
                    type="button"
                    className={styles.heatYearLabel}
                    onClick={() => {
                      setAllYears(false);
                      navTo(y);
                    }}
                    aria-label={`查看 ${y} 年热力图`}
                  >
                    {y}
                  </button>
                  <div className={styles.heatMiniGrid}>
                    {yWeeks.map((week, wIndex) =>
                      week.map((day) => (
                        <span
                          key={`${y}-${wIndex}-${day.date || 'x'}`}
                          className={`${styles.heatMini} ${
                            day.date ? levelClass(day.km) : styles.heatVoid
                          }`}
                        />
                      ))
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className={styles.heatScroll}>
          <div className={styles.heatLayout}>
            <div className={styles.heatWeekdays} aria-hidden="true">
              <span />
              <span>一</span>
              <span />
              <span>三</span>
              <span />
              <span>五</span>
              <span />
            </div>
            <div>
              <div className={styles.heatMonthRow} aria-hidden="true">
                {monthLabels.map((label, index) => (
                  <span key={index}>{label}</span>
                ))}
              </div>
              {/* a11y 2026-12-15：role="grid" 要求 row 子元素（axe aria-required-children critical）；
                  日历热力图为扁平按钮阵列，group 是正确语义 */}
              <div
                className={styles.heatGrid}
                role="group"
                aria-label={`${viewYear} 年逐日跑量`}
              >
                {weeks.map((week, wIndex) =>
                  week.map((day) =>
                    day.date ? (
                      <button
                        key={day.date}
                        type="button"
                        className={`${styles.heatCell} ${levelClass(day.km)} ${
                          day.date === today ? styles.heatToday : ''
                        }`}
                        onClick={() => onSelectDate(day.date)}
                        title={`${day.date} ${
                          day.km
                            ? `${formatDistanceKm(day.km)} km，${day.count} 次`
                            : '无记录'
                        }`}
                        aria-label={`${day.date} ${
                          day.km
                            ? `${formatDistanceKm(day.km)} km，${day.count} 次`
                            : '无记录'
                        }`}
                      />
                    ) : (
                      <span
                        key={`x-${wIndex}`}
                        className={`${styles.heatCell} ${styles.heatVoid}`}
                      />
                    )
                  )
                )}
              </div>
            </div>
          </div>
          <p className={styles.heatCaption}>
            {viewYear} 年：{yearStats.days} 个跑步日 ·{' '}
            {formatDistanceKm(yearStats.km)} km · 单日最长{' '}
            {formatDistanceKm(yearStats.bestKm)} km
          </p>
        </div>
      )}

      <div className={styles.heatLegend} aria-hidden="true">
        <span>少</span>
        <span className={styles.heatCell} />
        <span className={`${styles.heatCell} ${styles.heatL1}`} />
        <span className={`${styles.heatCell} ${styles.heatL2}`} />
        <span className={`${styles.heatCell} ${styles.heatL3}`} />
        <span className={`${styles.heatCell} ${styles.heatL4}`} />
        <span className={`${styles.heatCell} ${styles.heatL5}`} />
        <span>多</span>
      </div>
    </>
  );
};

export default CareerHeatmap;
