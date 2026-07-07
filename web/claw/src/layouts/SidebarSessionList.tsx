import { useCallback, useEffect, useMemo, useState } from "react";
import { Spin } from "antd";
import { useTranslation } from "react-i18next";
import { useLocation } from "react-router-dom";
import {
  SparkChatTabFill,
  SparkDownArrowLine,
} from "@agentscope-ai/icons";
import { getChannelLabel } from "../pages/Control/Channels/components";
import {
  useSessionListData,
  type ExtendedChatSession,
} from "../pages/Chat/components/ChatSessionDrawer/useSessionListData";
import { getSessionIdFromPath } from "../utils/sessionRoute";
import {
  useSessionListStore,
  syncSessionsGlobal,
  type ExtendedSession,
} from "../stores/sessionListStore";
import sessionApi from "../pages/Chat/sessionApi";
import SidebarSessionItem from "./SidebarSessionItem";
import styles from "./sidebarSessionList.module.less";

// ── Relative time helper ─────────────────────────────────────────────────

function getRelativeTime(timestamp: string | null | undefined): string {
  if (!timestamp) return "";
  const date = new Date(timestamp);
  if (isNaN(date.getTime())) return "";

  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffSec = Math.floor(diffMs / 1000);
  const diffMin = Math.floor(diffSec / 60);
  const diffHour = Math.floor(diffMin / 60);
  const diffDay = Math.floor(diffHour / 24);
  const diffMonth = Math.floor(diffDay / 30);
  const diffYear = Math.floor(diffDay / 365);

  if (diffSec < 60) return "刚刚";
  if (diffMin < 60) return `${diffMin}分钟前`;
  if (diffHour < 24) return `${diffHour}小时前`;
  if (diffDay < 30) return `${diffDay}天前`;
  if (diffMonth < 12) return `${diffMonth}个月前`;
  return `${diffYear}年前`;
}

// ── Component ─────────────────────────────────────────────────────────────

export interface SidebarSessionListProps {
  /** Called when user clicks "New Chat". Provided by parent (Sidebar) which has navigate(). */
  onNewChat?: () => void;
  /** Called when user clicks a session. Provided by parent for direct navigation. */
  onSessionClick?: (sessionId: string) => void;
}

export default function SidebarSessionList({
  onNewChat,
  onSessionClick: onSessionClickProp,
}: SidebarSessionListProps = {}) {
  const { t } = useTranslation();
  const location = useLocation();
  const currentSessionId = getSessionIdFromPath(location.pathname) ?? undefined;

  const [historyCollapsed, setHistoryCollapsed] = useState(false);

  const storeSessionsRaw = useSessionListStore((s) => s.sessions);
  const storeSessions = storeSessionsRaw as ExtendedChatSession[];

  // setSessions updates Zustand store for cross-component sync
  const setSessions = useCallback((sessions: ExtendedChatSession[]) => {
    syncSessionsGlobal(sessions as ExtendedSession[]);
  }, []);

  // ── Re-fetch sessions helper ─────────────────────────────────────────
  const refetchSessions = useCallback(() => {
    sessionApi.getSessionList(true).then((list) => {
      syncSessionsGlobal(list as unknown as ExtendedSession[]);
    }).catch(() => {});
  }, []);

  // ── Safety net: if store is empty after useSessionListData effect, show loading then fetch ──
  // Note: useSessionListData (called below with active=true) will fetch sessions.
  // This effect is only a safety net in case the effect didn't fire for some reason.
  useEffect(() => {
    const store = useSessionListStore.getState();
    if (store.sessions.length === 0) {
      // useSessionListData should handle fetching; this is just a safety trigger
      // No-op: let the hook's effect handle it
    }
  }, []);

  // ── Refresh on visibility change (tab switch) ────────────────────────
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        refetchSessions();
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [refetchSessions]);

  /**
   * Session click: prefer injected callback (direct navigate from Sidebar),
   * fall back to DOM event for backward compat when used standalone.
   */
  const onSessionClick = useCallback(
    (sessionId: string) => {
      if (onSessionClickProp) {
        onSessionClickProp(sessionId);
      } else {
        window.dispatchEvent(
          new CustomEvent("liteknow:sidebar-select-session", {
            detail: { sessionId },
          }),
        );
      }
    },
    [onSessionClickProp],
  );

  const {
    sortedSessions,
    loading,
    switchingSessionId,
    editingSessionId,
    editValue,
    handleSessionClick,
    handleEditStart,
    handleDelete,
    handlePinToggle,
    handleEditChange,
    handleEditSubmit,
    handleEditCancel,
    refreshSessions,
  } = useSessionListData(storeSessions, setSessions, {
    active: true,
    currentSessionId,
    onSessionClick,
  });

  const handleNewChat = useCallback(() => {
    if (onNewChat) {
      onNewChat();
    } else {
      window.dispatchEvent(new CustomEvent("liteknow:sidebar-new-chat"));
    }
  }, [onNewChat]);

  const renderItem = (session: ExtendedChatSession) => {
    const channelKey = session.channel?.trim() || "";
    const channelLabel = channelKey
      ? getChannelLabel(channelKey, t)
      : undefined;
    const isEditing = editingSessionId === session.id;
    const isDisabled =
      !!switchingSessionId && session.id !== switchingSessionId;
    const relativeTime = getRelativeTime(session.updatedAt ?? session.createdAt);

    return (
      <SidebarSessionItem
        key={session.id}
        sessionId={session.id!}
        name={session.name || "New Chat"}
        channelKey={channelKey || undefined}
        channelLabel={channelLabel}
        chatStatus={session.status}
        generating={session.generating}
        pinned={session.pinned}
        relativeTime={relativeTime}
        active={
          session.id === currentSessionId ||
          (!!currentSessionId && session.realId === currentSessionId)
        }
        disabled={isDisabled}
        editing={isEditing}
        editValue={isEditing ? editValue : undefined}
        onClick={handleSessionClick}
        onEdit={handleEditStart}
        onDelete={handleDelete}
        onPin={handlePinToggle}
        onEditChange={handleEditChange}
        onEditSubmit={handleEditSubmit}
        onEditCancel={handleEditCancel}
      />
    );
  };

  return (
    <div
      className={styles.sessionList}
      style={switchingSessionId ? { pointerEvents: "none" } : undefined}
    >
      {/* Conversation history header (collapsible) */}
      <button
        className={styles.historyHeader}
        onClick={() => setHistoryCollapsed((c) => !c)}
      >
        <span className={styles.historyLabel}>
          {t("chat.conversationHistory", "任务列表")}
          {!historyCollapsed && sortedSessions.length > 0 && (
            <span className={styles.sessionCount}>
              {sortedSessions.length}
            </span>
          )}
        </span>
        <span
          className={styles.historyChevron}
          style={{
            transform: historyCollapsed ? "rotate(-90deg)" : "rotate(0deg)",
          }}
        >
          <SparkDownArrowLine size={12} />
        </span>
      </button>

      {/* Session list */}
      {!historyCollapsed && (
        <div className={styles.scroll}>
          {loading && sortedSessions.length === 0 && (
            <div className={styles.loadingState}>
              <Spin size="small" />
            </div>
          )}
          {!loading && sortedSessions.length === 0 && (
            <div className={styles.emptyState}>
              <div className={styles.emptyIcon}>
                <SparkChatTabFill size={24} />
              </div>
              <div className={styles.emptyText}>
                {t("chat.sessionPanel.noConversations", "暂无任务")}
              </div>
              <div className={styles.emptyHint}>
                {t("chat.sessionPanel.startChatHint", "开始新对话，历史将展示在此")}
              </div>
            </div>
          )}

          {/* Flat session list with relative time */}
          {sortedSessions?.map(renderItem)}
        </div>
      )}
    </div>
  );
}
