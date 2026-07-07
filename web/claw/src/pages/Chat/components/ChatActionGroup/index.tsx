import React, { useState } from "react";
import { IconButton } from "@agentscope-ai/design";
import { SparkSearchLine } from "@agentscope-ai/icons";
import { MenuUnfoldOutlined, MenuFoldOutlined } from "@ant-design/icons";
import { useTranslation } from "react-i18next";
import { Flex, Tooltip } from "antd";
import ChatSearchPanel from "../ChatSearchPanel";
import PlanPanel from "../../../../components/PlanPanel";

const PlanIcon = () => (
  <svg
    width="1em"
    height="1em"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M9 11l3 3L22 4" />
    <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
  </svg>
);

interface ChatActionGroupProps {
  planEnabled?: boolean;
  onToggleRightSidebar?: () => void;
  rightSidebarOpen?: boolean;
}

const ChatActionGroup: React.FC<ChatActionGroupProps> = ({
  planEnabled = false,
  onToggleRightSidebar,
  rightSidebarOpen = false,
}) => {
  const { t } = useTranslation();

  const [searchOpen, setSearchOpen] = useState(false);
  const [planOpen, setPlanOpen] = useState(false);

  return (
    <Flex gap={8} align="center">
      {planEnabled && (
        <Tooltip title={t("plan.title", "Plan")} mouseEnterDelay={0.5}>
          <IconButton
            bordered={false}
            icon={<PlanIcon />}
            onClick={() => setPlanOpen(true)}
          />
        </Tooltip>
      )}
      <Tooltip title={t("chat.searchTooltip")} mouseEnterDelay={0.5}>
        <IconButton
          bordered={false}
          icon={<SparkSearchLine />}
          onClick={() => setSearchOpen(true)}
        />
      </Tooltip>
      {onToggleRightSidebar && (
        <Tooltip
          title={
            rightSidebarOpen
              ? t("chat.hideRightSidebar", "隐藏侧边栏")
              : t("chat.showRightSidebar", "显示侧边栏")
          }
          mouseEnterDelay={0.5}
        >
          <IconButton
            bordered={false}
            icon={rightSidebarOpen ? <MenuFoldOutlined /> : <MenuUnfoldOutlined />}
            onClick={onToggleRightSidebar}
          />
        </Tooltip>
      )}
      <ChatSearchPanel open={searchOpen} onClose={() => setSearchOpen(false)} />
      {planEnabled && (
        <PlanPanel open={planOpen} onClose={() => setPlanOpen(false)} />
      )}
    </Flex>
  );
};

export default ChatActionGroup;
