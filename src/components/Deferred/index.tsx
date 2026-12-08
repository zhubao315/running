import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
  type RefObject,
} from 'react';

import {
  ensureYears,
  getSnapshot,
  isReadyFor,
  retryYears,
  subscribe,
} from '@/utils/activityStore';
import styles from './style.module.css';

const useInViewOnce = <T extends HTMLElement>(): [RefObject<T | null>, boolean] => {
  const ref = useRef<T>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const element = ref.current;
    if (!element || visible) return undefined;
    if (typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return undefined;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      // Start fetching a screen ahead so scrolling never hits a wall.
      { rootMargin: '600px 0px' }
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [visible]);

  return [ref, visible];
};

const needKey = (need: 'all' | readonly string[]): string =>
  need === 'all' ? 'all' : [...need].sort().join(',');

const SkeletonRows = ({ height }: { height: number }) => (
  <div aria-hidden="true" className={styles.skeleton} style={{ height }}>
    <span className={styles.shimmer} />
  </div>
);

interface IDeferredYearsProps {
  /** Which years this section reads; `'all'` covers every known year. */
  need: 'all' | readonly string[];
  /** Years to load once visible, without gating the children on them. */
  prefetch?: 'all' | readonly string[];
  /** Approximate content height so the page does not jump when data lands. */
  minHeight?: number;
  label: string;
  children: ReactNode;
}

/**
 * Renders children only when the years the section needs are loaded.
 * Until then it reserves space with a shimmer; while in view it asks the
 * store for those years, so below-the-fold history is fetched by scrolling,
 * never eagerly on first paint. Failed years surface a message and a retry
 * instead of silently showing fewer records than the site claims to hold.
 */
const DeferredYears = ({
  need,
  prefetch,
  minHeight = 360,
  label,
  children,
}: IDeferredYearsProps) => {
  const [ref, visible] = useInViewOnce<HTMLDivElement>();
  const state = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const key = needKey(need);
  const prefetchKey = prefetch === undefined ? null : needKey(prefetch);

  useEffect(() => {
    if (!visible) return;
    ensureYears(need === 'all' ? 'all' : key.split(','));
    if (prefetchKey !== null) {
      ensureYears(prefetch === 'all' ? 'all' : prefetchKey.split(','));
    }
  }, [visible, key, prefetchKey, need, prefetch]);

  const ready = useMemo(() => isReadyFor(need), [need, state.version]);
  const failed = useMemo(() => {
    const years = need === 'all' ? Object.keys(state.failedYears) : need;
    return years
      .map((year) => state.failedYears[year])
      .filter((message): message is string => Boolean(message));
  }, [need, state.version]);

  return (
    <div ref={ref}>
      {ready ? (
        children
      ) : (
        <div aria-busy={!failed.length} aria-label={`${label}加载中`}>
          <SkeletonRows height={minHeight} />
          <p className={styles.deferNote}>
            {failed.length ? (
              <>
                {failed.join('；')}
                <button
                  type="button"
                  className={styles.deferRetry}
                  onClick={() => retryYears(need === 'all' ? 'all' : key.split(','))}
                >
                  重试
                </button>
              </>
            ) : visible ? (
              `正在加载${label}…`
            ) : (
              `滚动到此处加载${label}`
            )}
          </p>
        </div>
      )}
    </div>
  );
};

export default DeferredYears;
