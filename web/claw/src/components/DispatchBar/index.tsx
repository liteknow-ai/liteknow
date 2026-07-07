import { Tag, Tooltip, Button, Popover } from "antd";
import { SwapOutlined, TeamOutlined, RobotOutlined } from "@ant-design/icons";
import { useDispatchStore } from "../../stores/dispatchStore";
import type { RouteInfo } from "../../stores/dispatchStore";
import DispatchSelector from "../DispatchSelector";
import { useState } from "react";

interface DispatchBarProps {
  sessionId?: string;
}

export default function DispatchBar({ sessionId }: DispatchBarProps) {
  const currentRoute = useDispatchStore((s) => s.currentRoute);
  const [selectorOpen, setSelectorOpen] = useState(false);

  if (!currentRoute || currentRoute.type === "default" || !currentRoute.targetName) {
    return null;
  }

  const icon = currentRoute.type === "team" ? <TeamOutlined /> : <RobotOutlined />;
  const color = currentRoute.type === "team" ? "blue" : "purple";

  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        padding: "6px 16px",
        background: "var(--ant-color-bg-elevated, #fafafa)",
        borderBottom: "1px solid var(--ant-color-border-secondary, #f0f0f0)",
        fontSize: 13,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <span style={{ color: "var(--ant-color-text-secondary, #999)", fontSize: 12 }}>
          当前服务
        </span>
        <Popover
          content={
            <DispatchSelector
              sessionId={sessionId}
              onSelect={() => setSelectorOpen(false)}
            />
          }
          trigger="click"
          open={selectorOpen}
          onOpenChange={setSelectorOpen}
        >
          <Tag
            color={color}
            style={{ cursor: "pointer", margin: 0, fontSize: 13, padding: "2px 10px" }}
          >
            {icon}
            <span style={{ marginLeft: 4 }}>
              {currentRoute.targetName}
            </span>
          </Tag>
        </Popover>
        {currentRoute.pinned && (
          <span style={{ color: "var(--ant-color-warning, #faad14)", fontSize: 11 }}>
            已固定
          </span>
        )}
      </div>
      <Tooltip title="换一个">
        <Button
          type="text"
          size="small"
          icon={<SwapOutlined />}
          onClick={() => setSelectorOpen(true)}
        />
      </Tooltip>
    </div>
  );
}
