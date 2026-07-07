import React from "react";
import { useChatAnywhereSessionsState } from "@agentscope-ai/chat";
import { useLocation } from "react-router-dom";
import { useCodingMode } from "../../../../stores/codingModeStore";
import { getSessionIdFromPath } from "../../../../utils/sessionRoute";
import styles from "./index.module.less";

const ChatHeaderTitle: React.FC = () => {
  const { sessions, currentSessionId } = useChatAnywhereSessionsState();
  const { codingMode } = useCodingMode();
  const location = useLocation();
  const urlSessionId = getSessionIdFromPath(location.pathname);

  // 新会话（URL 无 sessionId）时不显示标题，参考 Trae Work 设计：
  // 只有定位到已有聊天会话后才显示标题
  if (!urlSessionId) return null;

  const currentSession = sessions.find((s) => s.id === currentSessionId);
  const chatName = currentSession?.name || "New Chat";

  const className = codingMode
    ? `${styles.chatName} ${styles.chatNameCoding}`
    : styles.chatName;

  return <span className={className}>{chatName}</span>;
};

export default ChatHeaderTitle;
