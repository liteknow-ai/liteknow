import {
  Layout,
  Menu,
  Button,
  Modal,
  Input,
  Form,
  Tooltip,
  Dropdown,
  Spin,
} from "antd";
import type { MenuProps } from "antd";
import { useState, useEffect, useMemo, useCallback } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useAppMessage } from "../hooks/useAppMessage";
import {
  SparkChatTabFill,
  SparkExitFullscreenLine,
  SparkSearchUserLine,
  SparkMenuExpandLine,
  SparkMenuFoldLine,
  SparkEmailLine,
  SparkSettingLine,
  SparkSearchLine,
} from "@agentscope-ai/icons";

import SidebarSessionList from "./SidebarSessionList";
import { clearAuthToken, getUserInfo, clearUserInfo } from "../api/config";
import { authApi } from "../api/modules/auth";
import api from "../api";
import { useCodingMode } from "../stores/codingModeStore";
import { buildSessionPath, getSessionIdFromPath } from "../utils/sessionRoute";
import sessionApi from "../pages/Chat/sessionApi";
import styles from "./index.module.less";
import { useTheme } from "../contexts/ThemeContext";
import { useMenuItems, useRoutes } from "../plugins/registry/hooks";
import { Slot } from "../plugins/registry/Slot";
import {
  deriveOpenKeys,
  findMenuItem,
  flattenMenu,
  renderIcon,
  routeIdToPath,
  toAntdItems,
} from "./registry/adapter";
import type { FlatMenuEntry } from "./registry/adapter";
import type { MenuItem } from "../plugins/registry/types";
import type { ReactNode } from "react";
import { openExternalLink } from "../utils/openExternalLink";
import {
  GITHUB_URL,
  getDocsUrl,
  getFeatureDemosUrl,
  getFaqUrl,
  getReleaseNotesUrl,
  PYPI_URL,
  ONE_HOUR_MS,
  UPDATE_MD,
  isStableVersion,
  compareVersions,
} from "./constants";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  CopyOutlined,
  CheckOutlined,
  TagOutlined,
  GithubOutlined,
  FileTextOutlined,
  ReadOutlined,
  PlayCircleOutlined,
  QuestionCircleOutlined,
  BulbOutlined,
  TranslationOutlined,
} from "@ant-design/icons";

// ─── Code block with copy button ──────────────────────────────────────────────
function UpdateCodeBlock({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  const handleCopy = () => {
    navigator.clipboard.writeText(code).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };
  return (
    <div className={styles.codeBlock}>
      <code className={styles.codeBlockInner}>{code}</code>
      <button
        className={`${styles.copyBtn} ${
          copied ? styles.copyBtnCopied : styles.copyBtnDefault
        }`}
        onClick={handleCopy}
        title="Copy"
      >
        {copied ? <CheckOutlined /> : <CopyOutlined />}
      </button>
    </div>
  );
}

// ── Layout ────────────────────────────────────────────────────────────────

const { Sider } = Layout;
const MOBILE_SIDEBAR_QUERY = "(max-width: 768px)";

function isMobileSidebarViewport() {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia(MOBILE_SIDEBAR_QUERY).matches
  );
}

// ── Types ─────────────────────────────────────────────────────────────────

interface SidebarProps {
  /** Route id of the currently active page (e.g. "core.workspace"). */
  selectedKey: string;
}

// ── Sidebar ───────────────────────────────────────────────────────────────

export default function Sidebar({ selectedKey }: SidebarProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const { t, i18n } = useTranslation();
  const { message } = useAppMessage();
  const { isDark, setThemeMode, themeMode } = useTheme();
  // When coding mode is on, the sidebar "Chat" entry should land on /coding
  // (FileTree + Editor + Chat panel) rather than the bare Chat page.
  const { codingMode } = useCodingMode();
  const currentSessionId = getSessionIdFromPath(location.pathname);
  const chatPath = buildSessionPath(
    codingMode ? "coding" : "chat",
    currentSessionId,
  );
  const [authEnabled, setAuthEnabled] = useState(false);

  // Version / update state (moved from Header)
  const [version, setVersion] = useState<string>("");
  const [latestVersion, setLatestVersion] = useState<string>("");
  const [updateModalOpen, setUpdateModalOpen] = useState(false);
  const [updateMarkdown, setUpdateMarkdown] = useState<string>("");

  const handleNewChat = useCallback(() => {
    const onChatPage =
      location.pathname.startsWith("/chat") ||
      location.pathname.startsWith("/coding");
    if (onChatPage) {
      window.dispatchEvent(new CustomEvent("liteknow:sidebar-new-chat"));
    } else {
      sessionStorage.setItem("liteknow_pending_new_chat", "1");
      const mode = codingMode ? "coding" : "chat";
      navigate(`/${mode}`);
    }
  }, [location.pathname, navigate, codingMode]);

  const handleSidebarSessionClick = useCallback(
    (sessionId: string) => {
      const mode = codingMode ? "coding" : "chat";
      const effectiveId = sessionApi.getEffectiveSessionId(sessionId);
      const targetPath = buildSessionPath(mode, effectiveId);
      navigate(targetPath);
    },
    [codingMode, navigate],
  );
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [accountLoading, setAccountLoading] = useState(false);
  const [accountForm] = Form.useForm();
  const [collapsed, setCollapsed] = useState(false);
  const [isMobile, setIsMobile] = useState(isMobileSidebarViewport);
  const [userInfo] = useState(getUserInfo);

  // Menu + route snapshots from registry (builtin + plugin registrations merged).
  const agentMenu = useMenuItems("primary.agentScoped");
  const settingsMenu = useMenuItems("primary.settings");
  const routes = useRoutes();

  // ── Effects ──────────────────────────────────────────────────────────────

  useEffect(() => {
    authApi
      .getStatus()
      .then((res) => setAuthEnabled(res.enabled))
      .catch(() => {});
  }, []);

  // ── Version / update checks (moved from Header) ─────────────────────────
  useEffect(() => {
    api
      .getVersion()
      .then((res) => setVersion(res?.version ?? ""))
      .catch(() => {});
  }, []);

  useEffect(() => {
    fetch(PYPI_URL)
      .then((res) => res.json())
      .then((data) => {
        const releases = data?.releases ?? {};
        const versionsWithTime = Object.entries(releases)
          .filter(([v]) => isStableVersion(v))
          .map(([v, files]) => {
            const fileList = files as Array<{ upload_time_iso_8601?: string }>;
            const latestUpload = fileList
              .map((f) => f.upload_time_iso_8601)
              .filter(Boolean)
              .sort()
              .pop();
            return { version: v, uploadTime: latestUpload || "" };
          });
        versionsWithTime.sort((a, b) => {
          const timeDiff =
            new Date(b.uploadTime).getTime() - new Date(a.uploadTime).getTime();
          return timeDiff !== 0
            ? timeDiff
            : compareVersions(b.version, a.version);
        });
        const versions = versionsWithTime.map((v) => v.version);
        const latest = versions[0] ?? data?.info?.version ?? "";
        const releaseTime = versionsWithTime.find((v) => v.version === latest)
          ?.uploadTime;
        const isOldEnough =
          !!releaseTime &&
          new Date(releaseTime) <= new Date(Date.now() - ONE_HOUR_MS);
        if (isOldEnough) {
          setLatestVersion(latest);
        } else {
          setLatestVersion("");
        }
      })
      .catch(() => {});
  }, []);

  const hasUpdate =
    !!version && !!latestVersion && compareVersions(latestVersion, version) > 0;

  const handleOpenUpdateModal = () => {
    setUpdateMarkdown("");
    setUpdateModalOpen(true);
    const lang = i18n.language?.startsWith("zh")
      ? "zh"
      : i18n.language?.startsWith("ru")
      ? "ru"
      : "en";
    const faqLang = lang === "zh" ? "zh" : "en";
    const url = `https://liteknow.agentscope.io/docs/faq.${faqLang}.md`;
    fetch(url, { cache: "no-cache" })
      .then((res) => (res.ok ? res.text() : Promise.reject()))
      .then((text) => {
        const zhPattern = /###\s*LiteKnow如何更新[\s\S]*?(?=\n###|$)/;
        const enPattern = /###\s*How to update LiteKnow[\s\S]*?(?=\n###|$)/;
        const match = text.match(faqLang === "zh" ? zhPattern : enPattern);
        setUpdateMarkdown(
          match && lang !== "ru"
            ? match[0].trim()
            : UPDATE_MD[lang] ?? UPDATE_MD.en,
        );
      })
      .catch(() => {
        setUpdateMarkdown(UPDATE_MD[lang] ?? UPDATE_MD.en);
      });
  };

  const handleNavClick = (url: string) => {
    openExternalLink(url);
  };

  const changeLanguage = (lang: string) => {
    i18n.changeLanguage(lang);
    localStorage.setItem("language", lang);
  };

  useEffect(() => {
    if (
      typeof window === "undefined" ||
      typeof window.matchMedia !== "function"
    ) {
      return;
    }

    const mediaQuery = window.matchMedia(MOBILE_SIDEBAR_QUERY);
    const syncMobileSidebar = () => {
      setIsMobile(mediaQuery.matches);
      if (mediaQuery.matches) {
        setCollapsed(true);
      }
    };

    syncMobileSidebar();
    mediaQuery.addEventListener("change", syncMobileSidebar);

    return () => {
      mediaQuery.removeEventListener("change", syncMobileSidebar);
    };
  }, []);

  const agentMenuItems = useMemo(
    () => toAntdItems(agentMenu, { collapsed }),
    [agentMenu, collapsed],
  );

  const openKeys = useMemo(
    () => [...deriveOpenKeys(agentMenu), ...deriveOpenKeys(settingsMenu)],
    [agentMenu, settingsMenu],
  );

  const collapsedNavItems = useMemo(() => {
    const stickyChat: FlatMenuEntry = {
      key: "core.chat",
      icon: <SparkChatTabFill size={18} />,
      path: chatPath,
      label: t("nav.chat"),
    };
    // Filter out core.chat from flattened menus since it's handled by stickyChat
    const withoutChat = (items: FlatMenuEntry[]) =>
      items.filter((i) => i.key !== "core.chat");
    return [
      stickyChat,
      ...withoutChat(flattenMenu(agentMenu, routes, 18)),
      ...withoutChat(flattenMenu(settingsMenu, routes, 18)),
    ];
  }, [agentMenu, settingsMenu, routes, chatPath, t]);

  // ── Handlers ──────────────────────────────────────────────────────────────

  const handleMenuClick = (key: string, allItems: MenuItem[]) => {
    // "新建任务" creates a new chat instead of navigating
    if (key === "core.chat") {
      handleNewChat();
      return;
    }

    const item = findMenuItem(allItems, key);
    if (item?.href) {
      window.open(item.href, "_blank", "noopener,noreferrer");
      return;
    }
    const path = routeIdToPath(item?.route, routes);
    if (path) navigate(path);
  };

  const handleChangePassword = async (values: {
    currentPassword: string;
    newPassword?: string;
    confirmPassword?: string;
  }) => {
    const trimmedPassword = values.newPassword?.trim() || undefined;

    if (!trimmedPassword) {
      message.error(t("account.passwordEmpty"));
      return;
    }

    setAccountLoading(true);
    try {
      await authApi.changePassword(values.currentPassword, trimmedPassword);
      message.success(t("account.updateSuccess"));
      setAccountModalOpen(false);
      accountForm.resetFields();
      clearAuthToken();
      window.location.href = "/login";
    } catch (err: unknown) {
      const raw = err instanceof Error ? err.message : "";
      let msg = t("account.updateFailed");
      if (raw.includes("当前密码不正确") || raw.includes("password is incorrect")) {
        msg = t("account.wrongPassword");
      } else if (raw) {
        msg = raw;
      }
      message.error(msg);
    } finally {
      setAccountLoading(false);
    }
  };

  // ── User dropdown menu ────────────────────────────────────────────────────

  const userDropdownItems: MenuProps["items"] = [
    {
      key: "account",
      icon: <SparkSearchUserLine size={16} />,
      label: t("userMenu.changePassword"),
    },
    {
      key: "settings",
      icon: <SparkSettingLine size={16} />,
      label: t("nav.settings"),
    },
    {
      key: "theme",
      icon: <BulbOutlined />,
      label: t("theme.title", "主题"),
      children: [
        {
          key: "light",
          label: t("theme.light"),
        },
        {
          key: "dark",
          label: t("theme.dark"),
        },
        {
          key: "system",
          label: t("theme.system"),
        },
      ],
    },
    {
      key: "language",
      icon: <TranslationOutlined />,
      label: t("settings.language", "语言"),
      children: [
        { key: "en", label: "English" },
        { key: "zh", label: "简体中文" },
        { key: "ja", label: "日本語" },
        { key: "ru", label: "Русский" },
        { key: "pt-BR", label: "Português (Brasil)" },
      ],
    },
    { type: "divider" },
    {
      key: "tutorial",
      icon: <ReadOutlined />,
      label: t("header.tutorial"),
    },
    {
      key: "featureDemos",
      icon: <PlayCircleOutlined />,
      label: t("header.featureDemos"),
    },
    {
      key: "changelog",
      icon: <FileTextOutlined />,
      label: t("header.changelog"),
    },
    {
      key: "faq",
      icon: <QuestionCircleOutlined />,
      label: t("header.faq"),
    },
    {
      key: "github",
      icon: <GithubOutlined />,
      label: t("header.github"),
    },
    { type: "divider" },
    {
      key: "checkUpdate",
      icon: <SparkEmailLine size={16} />,
      label: t("userMenu.checkUpdate"),
    },
    { type: "divider" },
    {
      key: "logout",
      icon: <SparkExitFullscreenLine size={16} />,
      label: t("userMenu.logout"),
      danger: true,
    },
  ];

  const handleUserMenuClick: MenuProps["onClick"] = ({ key }) => {
    switch (key) {
      case "account":
        accountForm.resetFields();
        setAccountModalOpen(true);
        break;
      case "settings":
        navigate("/settings");
        break;
      case "light":
      case "dark":
      case "system":
        setThemeMode(key as "light" | "dark" | "system");
        break;
      case "en":
      case "zh":
      case "ja":
      case "ru":
      case "pt-BR":
        changeLanguage(key);
        break;
      case "tutorial":
        handleNavClick(getDocsUrl(i18n.language));
        break;
      case "featureDemos":
        handleNavClick(getFeatureDemosUrl(i18n.language));
        break;
      case "changelog":
        handleNavClick(getReleaseNotesUrl(i18n.language));
        break;
      case "faq":
        handleNavClick(getFaqUrl(i18n.language));
        break;
      case "github":
        handleNavClick(GITHUB_URL);
        break;
      case "checkUpdate":
        message.info(t("userMenu.noUpdate"));
        break;
      case "logout":
        clearAuthToken();
        clearUserInfo();
        window.location.href = "/login";
        break;
    }
  };

  // ── Render ────────────────────────────────────────────────────────────────

  const siderWidth = collapsed ? (isMobile ? 56 : 72) : 280;
  // Sticky chat is active when on /chat* or /coding routes.
  const isChatActive =
    selectedKey === "core.chat" || selectedKey === "core.coding";
  // `renderIcon` retained for tree-shaking awareness.
  void renderIcon;

  return (
    <Sider
      width={siderWidth}
      className={`${styles.sider}${
        collapsed ? ` ${styles.siderCollapsed}` : ""
      }${isDark ? ` ${styles.siderDark}` : ""}`}
    >
      {/* ── Sidebar header: Logo + version + action buttons ── */}
      {!collapsed && (
        <div className={styles.siderHeader}>
          <div className={styles.logoWrapper}>
            <div className={styles.logoTextContainer}>
              <Slot name="header.logo" kind="replace">
                <span className={styles.logoText}>LiteKnow</span>
              </Slot>
              {version && (
                <span
                  className={`${styles.versionBadge} ${
                    hasUpdate
                      ? styles.versionBadgeClickable
                      : styles.versionBadgeDefault
                  }`}
                  onClick={() => hasUpdate && handleOpenUpdateModal()}
                >
                  {hasUpdate && (
                    <span className={styles.updateDot} />
                  )}
                  v{version}
                </span>
              )}
            </div>
          </div>
          <div className={styles.siderHeaderActions}>
            <Slot name="header.left" kind="fill" />
            <Tooltip title={collapsed ? t("common.expand") : t("common.collapse")}>
              <Button
                type="text"
                size="small"
                icon={
                  collapsed ? (
                    <SparkMenuExpandLine size={20} />
                  ) : (
                    <SparkMenuFoldLine size={20} />
                  )
                }
                onClick={() => setCollapsed(!collapsed)}
                className={styles.siderHeaderBtn}
              />
            </Tooltip>
            <Tooltip title={t("nav.search")}>
              <Button
                type="text"
                size="small"
                icon={<SparkSearchLine size={20} />}
                className={styles.siderHeaderBtn}
              />
            </Tooltip>
            <Slot name="header.right" kind="fill" />
          </div>
        </div>
      )}

      {collapsed ? (
        <nav className={styles.collapsedNav}>
          {collapsedNavItems.map((item) => {
            const isActive =
              item.key === "core.chat"
                ? isChatActive
                : selectedKey === item.key;
            return (
              <Tooltip
                key={item.key}
                title={item.label}
                placement="right"
                overlayInnerStyle={{
                  background: "rgba(0,0,0,0.75)",
                  color: "#fff",
                }}
              >
                <button
                  className={`${styles.collapsedNavItem} ${
                    isActive ? styles.collapsedNavItemActive : ""
                  }`}
                  onClick={() => {
                    if (item.key === "core.chat") {
                      handleNewChat();
                    } else if (item.href) {
                      window.open(item.href, "_blank", "noopener,noreferrer");
                    } else {
                      navigate(item.path);
                    }
                  }}
                >
                  {item.icon}
                </button>
              </Tooltip>
            );
          })}
        </nav>
      ) : (
        <>
          <div className={styles.chatEntrySection}>
            <Slot name="sider.top" kind="fill" />
            <Menu
              mode="inline"
              selectedKeys={[selectedKey]}
              openKeys={openKeys}
              onClick={({ key }) => handleMenuClick(String(key), agentMenu)}
              items={agentMenuItems}
              theme={isDark ? "dark" : "light"}
              className={styles.sideMenu}
            />
            <SidebarSessionList
              onNewChat={handleNewChat}
              onSessionClick={handleSidebarSessionClick}
            />
          </div>

          <Slot name="sider.bottom" kind="fill" />
        </>
      )}

      {/* Collapse/expand toggle - only visible in collapsed mode at bottom */}
      {collapsed && (
        <div className={styles.collapseToggleContainer}>
          <Button
            type="text"
            icon={<SparkMenuExpandLine size={20} />}
            onClick={() => setCollapsed(false)}
            className={styles.collapseToggle}
          />
        </div>
      )}

      {authEnabled && !collapsed && (
        <div className={styles.userSection}>
          <Dropdown
            menu={{
              items: userDropdownItems,
              onClick: handleUserMenuClick,
              selectedKeys: [themeMode, i18n.resolvedLanguage || i18n.language],
            }}
            placement="topRight"
            trigger={["click"]}
          >
            <button className={styles.userAvatarBtn}>
              <div className={styles.userAvatar}>
                {userInfo?.avatar ? (
                  <img
                    src={userInfo.avatar}
                    alt="avatar"
                    className={styles.userAvatarImg}
                  />
                ) : (
                  (userInfo?.nickname || userInfo?.username || "U").charAt(0).toUpperCase()
                )}
              </div>
              <div className={styles.userInfo}>
                <div className={styles.userName}>
                  {userInfo?.nickname || userInfo?.username || "User"}
                </div>
                <div className={styles.userRole}>
                  {userInfo?.roleCode || ""}
                </div>
              </div>
            </button>
          </Dropdown>
        </div>
      )}

      <Modal
        open={accountModalOpen}
        onCancel={() => setAccountModalOpen(false)}
        title={t("userMenu.changePassword")}
        footer={null}
        destroyOnHidden
        centered
      >
        <Form
          form={accountForm}
          layout="vertical"
          onFinish={handleChangePassword}
        >
          <Form.Item
            name="currentPassword"
            label={t("account.currentPassword")}
            rules={[
              { required: true, message: t("account.currentPasswordRequired") },
            ]}
          >
            <Input.Password />
          </Form.Item>
          <Form.Item name="newPassword" label={t("account.newPassword")}>
            <Input.Password placeholder={t("account.newPasswordPlaceholder")} />
          </Form.Item>
          <Form.Item
            name="confirmPassword"
            label={t("account.confirmPassword")}
            dependencies={["newPassword"]}
            rules={[
              ({ getFieldValue }) => ({
                validator(_, value) {
                  if (!value && !getFieldValue("newPassword")) {
                    return Promise.resolve();
                  }
                  if (value === getFieldValue("newPassword")) {
                    return Promise.resolve();
                  }
                  return Promise.reject(
                    new Error(t("account.passwordMismatch")),
                  );
                },
              }),
            ]}
          >
            <Input.Password
              placeholder={t("account.confirmPasswordPlaceholder")}
            />
          </Form.Item>
          <Form.Item>
            <Button
              type="primary"
              htmlType="submit"
              loading={accountLoading}
              block
            >
              {t("account.save")}
            </Button>
          </Form.Item>
        </Form>
      </Modal>

      {/* Update modal (moved from Header) */}
      <Modal
        title={null}
        open={updateModalOpen}
        onCancel={() => setUpdateModalOpen(false)}
        footer={[
          <Button key="close" onClick={() => setUpdateModalOpen(false)}>
            {t("common.close")}
          </Button>,
          <Button
            key="releases"
            type="primary"
            onClick={() => handleNavClick(getReleaseNotesUrl(i18n.language))}
          >
            {t("sidebar.updateModal.viewReleases")}
          </Button>,
        ]}
        width={960}
        className={styles.updateModal}
      >
        <div className={styles.updateModalBanner}>
          <div className={styles.updateModalBannerLeft}>
            <span className={styles.updateModalVersionTag}>
              <TagOutlined />
              Version {latestVersion || version}
            </span>
            <div className={styles.updateModalBannerTitle}>
              {t("sidebar.updateModal.title", {
                version: latestVersion || version,
              })}
            </div>
          </div>
        </div>
        <div className={styles.updateModalBody}>
          {updateMarkdown ? (
            <ReactMarkdown
              remarkPlugins={[remarkGfm]}
              components={{
                a({ href, children, ...props }: any) {
                  return (
                    <a
                      {...props}
                      href={href}
                      onClick={(e) => {
                        e.preventDefault();
                        if (href) handleNavClick(href);
                      }}
                      style={{ cursor: "pointer" }}
                    >
                      {children}
                    </a>
                  );
                },
                code({ node, className, children, ...props }: any) {
                  const match = /language-(\w+)/.exec(className || "");
                  const isBlock =
                    node?.position?.start?.line !== node?.position?.end?.line ||
                    match;
                  return isBlock ? (
                    <UpdateCodeBlock
                      code={String(children).replace(/\n$/, "")}
                    />
                  ) : (
                    <code className={styles.codeInline} {...props}>
                      {children}
                    </code>
                  );
                },
              }}
            >
              {updateMarkdown}
            </ReactMarkdown>
          ) : (
            <div className={styles.updateModalSpinWrapper}>
              <Spin />
            </div>
          )}
        </div>
      </Modal>
    </Sider>
  );
}
