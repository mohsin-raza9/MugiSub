import styles from './dashboard.module.css';

export default function ProfileLoading() {
  return <div className={styles.dashboard}><div className={styles.loading} role="status" aria-live="polite"><span className={styles.loadingBar} /><span className={styles.loadingBar} /><span className={styles.loadingBar} /><span className="sr-only">Loading your dashboard…</span></div></div>;
}
