import { useEffect, useMemo, useState } from 'react';
import SectionHeader from './SectionHeader';
import {
  computeProvinceStats,
  formatDistanceKm,
  formatNumber,
} from '@/utils/runningStats';
import { loadChinaGeoJson } from '@/utils/mapGeo';
import { locationForRun, type Activity } from '@/utils/utils';
import type { Feature } from 'geojson';
import type { RPGeometry } from '@/static/run_countries';
import styles from './style.module.css';

interface IProvinceMapProps {
  /** City / run-type quick filters apply; the year scope deliberately does not. */
  runs: Activity[];
  activeProvince: string | null;
  onSelectProvince: (_province: string) => void;
  onClearProvince: () => void;
}

type ProvinceFeature = Feature<RPGeometry, { name?: string }>;

/**
 * Web Mercator keeps China's shape recognisable at choropleth scale.
 * The y sign is negated on purpose: SVG's y grows downwards while Mercator
 * y grows north, so without the flip the map renders upside down.
 */
const mercator = (lon: number, lat: number): [number, number] => [
  lon,
  (-Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) * 180) / Math.PI,
];

const ringPath = (ring: number[][]): string =>
  ring
    .map((point, index) => {
      const [x, y] = mercator(point[0], point[1]);
      return `${index ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join('') + 'Z';

const featurePath = (feature: ProvinceFeature): string => {
  const { geometry } = feature;
  if (geometry.type === 'Polygon') {
    return geometry.coordinates.map(ringPath).join('');
  }
  if (geometry.type === 'MultiPolygon') {
    return geometry.coordinates
      .map((polygon) => polygon.map(ringPath).join(''))
      .join('');
  }
  return '';
};

const levelFor = (km: number): number => {
  // Absolute bands, not a ratio of the max: with one dominant province a
  // linear scale paints the whole map in the base colour.
  if (km >= 1000) return 5;
  if (km >= 200) return 4;
  if (km >= 50) return 3;
  if (km >= 10) return 2;
  if (km > 0) return 1;
  return 0;
};

const ProvinceMap = ({
  runs,
  activeProvince,
  onSelectProvince,
  onClearProvince,
}: IProvinceMapProps) => {
  const [features, setFeatures] = useState<ProvinceFeature[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    loadChinaGeoJson()
      .then((geo) => {
        if (alive) {
          setFeatures(geo.features as unknown as ProvinceFeature[]);
        }
      })
      .catch(() => {
        if (alive) setFailed(true);
      });
    return () => {
      alive = false;
    };
  }, []);

  const stats = useMemo(
    () =>
      computeProvinceStats(
        runs.map((run) => ({
          province: locationForRun(run).province,
          distanceKm: run.distance / 1000,
        }))
      ),
    [runs]
  );

  const kmByProvince = useMemo(() => {
    const map = new Map<string, number>();
    stats.forEach((stat) => map.set(stat.province, stat.distanceKm));
    return map;
  }, [stats]);

  const viewBox = useMemo(() => {
    if (!features?.length) return '0 0 100 100';
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    features.forEach((feature) => {
      const rings: number[][][] =
        feature.geometry.type === 'Polygon'
          ? feature.geometry.coordinates
          : feature.geometry.type === 'MultiPolygon'
            ? feature.geometry.coordinates.flat()
            : [];
      rings.forEach((ring) =>
        ring.forEach((point) => {
          const [x, y] = mercator(point[0], point[1]);
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        })
      );
    });
    const pad = (maxX - minX) * 0.02;
    return `${minX - pad} ${minY - pad} ${maxX - minX + pad * 2} ${
      maxY - minY + pad * 2
    }`;
  }, [features]);

  return (
    <>
      <SectionHeader title="省级足迹">
        {activeProvince ? (
          <button
            type="button"
            className={styles.provinceClear}
            onClick={onClearProvince}
          >
            清除「{activeProvince}」筛选 ×
          </button>
        ) : null}
      </SectionHeader>

      {failed ? (
        <p className={styles.provinceNote}>省界数据加载失败，稍后再试。</p>
      ) : !features ? (
        <p className={styles.provinceNote} aria-busy="true">
          省界数据加载中…
        </p>
      ) : (
        <div className={styles.provinceLayout}>
          <div className={styles.provinceMapWrap}>
            <svg
              viewBox={viewBox}
              className={styles.provinceSvg}
              role="group"
              aria-label="按累计跑量着色的中国省级地图"
            >
              {features.map((feature) => {
                const name = feature.properties?.name;
                if (!name) return null;
                const km = kmByProvince.get(name) ?? 0;
                const level = levelFor(km);
                const isActive = activeProvince === name;
                const toggle = () =>
                  isActive ? onClearProvince() : onSelectProvince(name);
                return (
                  <path
                    key={name}
                    d={featurePath(feature)}
                    className={`${styles.province} ${
                      styles[`provinceL${level}`]
                    } ${isActive ? styles.provinceActive : ''}`}
                    fillRule="evenodd"
                    role="button"
                    tabIndex={0}
                    aria-label={`${name}，${
                      km ? `${formatDistanceKm(km)} km` : '暂无记录'
                    }`}
                    onClick={toggle}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        toggle();
                      }
                    }}
                  >
                    <title>{`${name} · ${
                      km ? `${formatDistanceKm(km)} km` : '暂无记录'
                    }`}</title>
                  </path>
                );
              })}
            </svg>
          </div>

          <div className={styles.provinceList}>
            {stats.length ? (
              stats.map((stat, index) => (
                <button
                  key={stat.province}
                  type="button"
                  className={`${styles.provinceRow} ${
                    activeProvince === stat.province
                      ? styles.provinceRowActive
                      : ''
                  }`}
                  onClick={() =>
                    activeProvince === stat.province
                      ? onClearProvince()
                      : onSelectProvince(stat.province)
                  }
                  aria-pressed={activeProvince === stat.province}
                >
                  <span className={styles.provinceRank}>
                    {index + 1 < 10 ? `0${index + 1}` : index + 1}
                  </span>
                  <span className={styles.provinceName}>{stat.province}</span>
                  <span className={styles.provinceKm}>
                    {formatDistanceKm(stat.distanceKm)} km
                  </span>
                  <span className={styles.provinceCount}>
                    {formatNumber(stat.count)} 次
                  </span>
                </button>
              ))
            ) : (
              <p className={styles.provinceNote}>当前筛选下没有可定位的记录。</p>
            )}
            <p className={styles.provinceNote}>
              点击省份或榜单可筛选全站数据；着色档位（累计跑量）：≥0.5 / 10 /
              50 / 200 / 1,000 km 逐级加深。仅统计能解析到省份的记录，海外与
              无法定位的记录不参与着色。
            </p>
          </div>
        </div>
      )}
    </>
  );
};

export default ProvinceMap;
