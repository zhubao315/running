import useSiteMetadata from '@/hooks/useSiteMetadata';
import SportIcon from '@/components/SportIcon';
import type { YearTotals } from '@/utils/activityStore';
import styles from './style.module.css';

const dotDate = (date: string | null): string =>
  date ? date.replaceAll('-', '.') : '—';

interface IProfileProps {
  /** Career totals from the build-time summary — never partial. */
  totals: YearTotals | null;
  /** Country / province / city counts, same source. */
  footprint: { countries: number; provinces: number; cities: number } | null;
}

/**
 * Compact personal running archive.
 * One identity block + a single row of metadata tags. Counts, KPIs and
 * repeat dates are deliberately left to CoreMetrics — no duplication.
 * Everything shown here comes from the reconciled career summary, so the
 * hero is complete on the first paint while detail shards still load.
 */
const Profile = ({ totals, footprint }: IProfileProps) => {
  const meta = useSiteMetadata();

  const firstYear = totals?.firstDate?.slice(0, 4) ?? '';
  const lastYear = totals?.lastDate?.slice(0, 4) ?? '';
  const span = firstYear && lastYear ? `${firstYear}—${lastYear}` : '—';
  const sportKey = meta.siteUrl.replace(/\/$/, '').split('/').pop() ?? '';
  const footprintText =
    footprint && footprint.countries
      ? `${footprint.countries}/${footprint.provinces}/${footprint.cities}`
      : '—';

  return (
    <section className={styles.profile} aria-labelledby="profile-title">
      <div className={styles.identity}>
        <SportIcon name={sportKey} size={24} className={styles.sportIcon} />
        <div className={styles.identityText}>
          <p className={styles.eyebrow}>{sportKey.toUpperCase()} / PERSONAL ARCHIVE</p>
          <h1 id="profile-title" className={styles.profileTitle}>跑步生涯</h1>
          {meta.tagline ? <p className={styles.tagline}>{meta.tagline}</p> : null}
        </div>
      </div>
      <dl className={styles.metaTags}>
        <div className={styles.metaTag}>
          <dt>记录跨度</dt>
          <dd>{span}</dd>
        </div>
        <div className={styles.metaTag}>
          <dt>最近活动</dt>
          <dd>{dotDate(totals?.lastDate ?? null)}</dd>
        </div>
        <div className={styles.metaTag}>
          <dt>跑步足迹</dt>
          <dd>{footprintText}</dd>
        </div>
      </dl>
    </section>
  );
};

export default Profile;
