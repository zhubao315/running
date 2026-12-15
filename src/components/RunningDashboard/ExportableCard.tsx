import { useRef, useState, type ReactNode } from 'react';
import { downloadElementPng } from '@/utils/exportPng';
import styles from './style.module.css';

interface IExportableCardProps {
  /** File stem: the download is `running-<filename>-<date>.png`. */
  filename: string;
  /** Skip the card chrome for children that already bring their own box. */
  bare?: boolean;
  children: ReactNode;
}

/**
 * Card wrapper with a hover-revealed PNG export. The button is marked with
 * data-export-ui so exportPng can leave it out of the picture itself.
 */
const ExportableCard = ({
  filename,
  bare = false,
  children,
}: IExportableCardProps) => {
  const ref = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);

  const exportPng = async () => {
    if (!ref.current || busy) return;
    setBusy(true);
    try {
      await downloadElementPng(
        ref.current,
        `running-${filename}`
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className={
        bare ? styles.exportableBare : `card p-4 lg:p-6 ${styles.exportable}`
      }
      ref={ref}
    >
      {children}
      <div className={styles.exportFoot}>
        <button
          type="button"
          className={styles.exportBtn}
          data-export-ui="1"
          onClick={exportPng}
          disabled={busy}
          aria-label={`${busy ? '导出中…' : '导出 PNG'}：将本区域导出为 PNG 图片`}
        >
          {busy ? '导出中…' : '导出 PNG'}
        </button>
      </div>
    </div>
  );
};

export default ExportableCard;
