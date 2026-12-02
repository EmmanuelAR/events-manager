import { t } from "@/lib/i18n/dictionary";
import styles from "./Footer.module.css";

export function Footer() {
  return (
    <footer className={styles.footer}>
      <div className={`site-shell ${styles.inner}`}>
        <p className={styles.disclaimer}>{t.footerDisclaimer}</p>
      </div>
    </footer>
  );
}
