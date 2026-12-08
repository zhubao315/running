/**
 * Progressively-loaded view over the activity shards.
 *
 * Same hook name, same legacy fields (`activities`, `years`, `cities`…), so
 * existing components keep compiling — but `activities` now grows as year
 * shards arrive instead of being the whole history up front. The summary
 * fields (`careerTotals`, `yearPoints`, `careerUi`, `knownYears`) come from
 * the build-time engine output and are complete from the first render.
 *
 * Sections that need more than the boot years call `ensureYears`; below the
 * fold they usually sit inside <DeferredYears>, which asks when the section
 * scrolls into view. Consumers read data through the immutable snapshot, so
 * switching filters mid-flight simply re-renders with the newer state —
 * stale results never paint over the current filter.
 */
import { useMemo, useSyncExternalStore } from 'react';

import { locationForRun, titleForRun } from '@/utils/utils';
import {
  boot,
  careerTotals,
  careerUi,
  ensureYears,
  getSnapshot,
  latestYear,
  loadedActivities,
  retryYears,
  scopeYears,
  sourceCount,
  subscribe,
  yearPoints,
} from '@/utils/activityStore';

const useActivities = () => {
  const state = useSyncExternalStore(
    (listener) => {
      const unsubscribe = subscribe(listener);
      boot();
      return unsubscribe;
    },
    getSnapshot,
    getSnapshot
  );

  const activities = useMemo(
    () => loadedActivities(),
    // Shards land by version; the list itself changes only with it.
    [state.version]
  );

  // Aggregates legacy map/filter UI relies on. They are career-wide, so
  // components showing them must gate on `allReady` (or `ensureYears('all')`)
  // instead of painting a partial world.
  const aggregates = useMemo(() => {
    const cities: Record<string, number> = {};
    const runPeriod: Record<string, number> = {};
    const provinces: Set<string> = new Set();
    const countries: Set<string> = new Set();

    activities.forEach((run) => {
      const location = locationForRun(run);

      const periodName = titleForRun(run);
      if (periodName) {
        runPeriod[periodName] = runPeriod[periodName]
          ? runPeriod[periodName] + 1
          : 1;
      }

      const { city, province, country } = location;
      // drop only one char city
      if (city.length > 1) {
        cities[city] = cities[city] ? cities[city] + run.distance : run.distance;
      }
      if (province) provinces.add(province);
      if (country) countries.add(country);
    });

    return {
      cities,
      runPeriod,
      provinces: [...provinces],
      countries: [...countries],
    };
  }, [activities]);

  return {
    activities,
    years: [...scopeYears],
    thisYear: latestYear,

    // Shard state.
    version: state.version,
    readyYears: state.readyYears,
    loadingYears: state.loadingYears,
    failedYears: state.failedYears,
    allReady: state.allReady,
    loadedCount: state.loadedCount,
    totalRecords: sourceCount,

    // Build-time engine summaries, complete since the first render.
    careerTotals,
    careerUi,
    yearPoints,
    knownYears: scopeYears,

    ensureYears,
    retryYears,
    ...aggregates,
  };
};

export default useActivities;
