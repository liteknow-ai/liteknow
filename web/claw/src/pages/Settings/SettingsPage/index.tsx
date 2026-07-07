import { useMemo, type ComponentType } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useMenuItems, useRoutes } from "../../../plugins/registry/hooks";
import {
  flattenMenu,
} from "../../../layouts/registry/adapter";
import { useTheme } from "../../../contexts/ThemeContext";
import styles from "./index.module.less";

function SettingsLayout({ children }: { children?: React.ReactNode }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const { isDark } = useTheme();
  const routes = useRoutes();
  const settingsMenu = useMenuItems("primary.settings");

  const flatItems = useMemo(
    () => flattenMenu(settingsMenu, routes, 20),
    [settingsMenu, routes],
  );

  const currentPath = location.pathname;

  return (
    <div className={`${styles.settingsPage}${isDark ? ` ${styles.dark}` : ""}`}>
      <aside className={styles.sidebar}>
        <div className={styles.sidebarTitle}>{t("nav.settings")}</div>
        <nav className={styles.sidebarNav}>
          {flatItems.map((item) => {
            const isActive = item.path === currentPath;
            return (
              <button
                key={item.key}
                className={`${styles.navItem}${isActive ? ` ${styles.navItemActive}` : ""}`}
                onClick={() => {
                  if (item.href) {
                    window.open(item.href, "_blank", "noopener,noreferrer");
                  } else if (item.path) {
                    navigate(item.path);
                  }
                }}
              >
                <span className={styles.navIcon}>{item.icon}</span>
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </aside>
      <main className={styles.content}>
        {children ?? (
          <div className={styles.placeholder}>
            <h2>{t("nav.settings")}</h2>
            <p>{t("settingsPage.selectItem")}</p>
          </div>
        )}
      </main>
    </div>
  );
}

export function settingsLayoutWrapper<P extends object>(
  Inner: ComponentType<P>,
): ComponentType<P> {
  return function WrappedSettingsPage(props: P) {
    return (
      <SettingsLayout>
        <Inner {...props} />
      </SettingsLayout>
    );
  };
}

export default SettingsLayout;
