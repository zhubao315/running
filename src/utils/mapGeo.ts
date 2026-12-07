/**
 * Geography arrives only when the screen is about to show it.
 *
 * The world basemap (~300 KB) and the province polygons used to be static
 * imports in utils.ts, which dragged them into the eager vendors chunk: every
 * first paint paid for a basemap almost nobody zooms out to. Both files now
 * load on demand through this module — RunMap requests the world layer when
 * the user zooms out, ProvinceMap requests the provinces when it renders.
 * One promise per file, cached for the session.
 */

import type { FeatureCollection, Geometry } from 'geojson';
import type { RPGeometry } from '@/static/run_countries';

let worldPromise: Promise<FeatureCollection<Geometry>> | null = null;
let chinaPromise: Promise<FeatureCollection<RPGeometry>> | null = null;

export const loadWorldGeoJson = (): Promise<FeatureCollection<Geometry>> => {
  if (!worldPromise) {
    worldPromise = import('@surbowl/world-geo-json-zh/world.zh.json').then(
      (mod) => (mod.default ?? mod) as unknown as FeatureCollection<Geometry>
    );
  }
  return worldPromise;
};

export const loadChinaGeoJson = (): Promise<FeatureCollection<RPGeometry>> => {
  if (!chinaPromise) {
    chinaPromise = import('@/static/run_countries').then(
      (mod) => mod.chinaGeojson
    );
  }
  return chinaPromise;
};
