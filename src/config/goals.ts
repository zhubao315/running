/**
 * Annual distance goals — the only place these numbers live
 * (RUNNING_3_ROADMAP Phase 2, metrics dictionary §3).
 *
 * Household rule: the base goal stays at 1600 km and the stretch goal is
 * always the *next* calendar year's number (2026 → 2027 km), so the year and
 * the distance rhyme. Quarter themes follow 跑步计划（第三版 · 2026-11-30）:
 * Q1 探索与发现 · Q2 安全与乐跑 · Q3 突破与荣耀 · Q4 恢复与重建.
 *
 * Years without a config deliberately show no goal card: the plan started in
 * 2026, and the past is not retroactively assigned targets.
 */

export interface YearGoal {
  baseKm: number;
  stretchKm: number;
  /** Q1..Q4 themes of the annual plan, for the card's status chip. */
  themes?: [string, string, string, string];
}

export const GOALS: Record<number, YearGoal> = {
  2026: {
    baseKm: 1600,
    stretchKm: 2027,
    themes: ['探索与发现', '安全与乐跑', '突破与荣耀', '恢复与重建'],
  },
};

export const goalForYear = (year: number): YearGoal | null =>
  GOALS[year] ?? null;
