import { Tag, Input, List, Empty, Spin, Tabs } from "antd";
import { TeamOutlined, RobotOutlined } from "@ant-design/icons";
import { useState, useEffect, useRef, useMemo } from "react";
import { useDispatchStore } from "../../stores/dispatchStore";
import type { RoutableAgent, RoutableTeam } from "../../stores/dispatchStore";
import { routingApi } from "../../api/modules/routing";
import { useTheme } from "../../contexts/ThemeContext";

interface MentionInputProps {
  sessionId?: string;
}

/**
 * @mention 组件
 * - 在输入框中输入 @ 时弹出搜索面板
 * - 选中后将专家/团队添加到 @mentions 标签栏
 * - 标签支持删除
 * - 发送消息时自动清除 @mentions
 */
export default function MentionInput({ sessionId }: MentionInputProps) {
  const { isDark } = useTheme();
  const {
    mentionedAgentIds,
    mentionedTeamIds,
    routableAgents,
    routableTeams,
    addMentionedAgent,
    addMentionedTeam,
    removeMentionedAgent,
    removeMentionedTeam,
    setRoutableResources,
  } = useDispatchStore();
  const [panelOpen, setPanelOpen] = useState(false);
  const [searchText, setSearchText] = useState("");
  const [activeTab, setActiveTab] = useState("agents");
  const [loading, setLoading] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<any>(null);

  // Load routable resources if not already loaded
  useEffect(() => {
    if (routableAgents.length === 0 && routableTeams.length === 0) {
      setLoading(true);
      routingApi
        .getTargets()
        .then((data) => {
          setRoutableResources(data.agents || [], data.teams || []);
        })
        .catch(() => {})
        .finally(() => setLoading(false));
    }
  }, []);

  // Detect "@" keypress in the chat textarea
  useEffect(() => {
    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.key !== "@") return;
      const target = e.target as HTMLElement;
      if (target?.tagName !== "TEXTAREA") return;
      if (!target.closest('[class*="sender"]')) return;

      const textarea = target as HTMLTextAreaElement;
      const cursorPos = textarea.selectionStart;
      // cursorPos is after the @ that was just typed, so the char before @ is at cursorPos-2
      const charBefore = cursorPos > 1 ? textarea.value[cursorPos - 2] : " ";
      // Only trigger @mention at word boundary
      if (charBefore === " " || charBefore === "\n" || cursorPos <= 1) {
        setSearchText("");
        setActiveTab("agents");
        setPanelOpen(true);
        setTimeout(() => searchRef.current?.focus(), 100);
      }
    };

    document.addEventListener("keyup", handleKeyUp, true);
    return () => document.removeEventListener("keyup", handleKeyUp, true);
  }, []);

  // Close panel on click outside
  useEffect(() => {
    if (!panelOpen) return;
    const handleClick = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        setPanelOpen(false);
      }
    };
    // Delay to avoid immediate close from the trigger click
    setTimeout(() => document.addEventListener("mousedown", handleClick), 0);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [panelOpen]);

  // Get mentioned agent/team names for display
  const mentionedAgentNames = mentionedAgentIds
    .map((id) => {
      const agent = routableAgents.find((a) => Number(a.id) === id);
      return agent ? { id, name: agent.name || `专家 #${id}` } : null;
    })
    .filter(Boolean) as { id: number; name: string }[];

  const mentionedTeamNames = mentionedTeamIds
    .map((id) => {
      const team = routableTeams.find((t) => t.id === id);
      return team ? { id, name: team.name || `团队 #${id}` } : null;
    })
    .filter(Boolean) as { id: number; name: string }[];

  const filteredAgents = useMemo(() => {
    if (!searchText) return routableAgents;
    const q = searchText.toLowerCase();
    return routableAgents.filter(
      (a) =>
        a.name?.toLowerCase().includes(q) ||
        a.role?.toLowerCase().includes(q) ||
        a.description?.toLowerCase().includes(q),
    );
  }, [routableAgents, searchText]);

  const filteredTeams = useMemo(() => {
    if (!searchText) return routableTeams;
    const q = searchText.toLowerCase();
    return routableTeams.filter((t) => t.name?.toLowerCase().includes(q));
  }, [routableTeams, searchText]);

  const handleSelectAgent = (agent: RoutableAgent) => {
    addMentionedAgent(Number(agent.id));
    setPanelOpen(false);
  };

  const handleSelectTeam = (team: RoutableTeam) => {
    addMentionedTeam(team.id);
    setPanelOpen(false);
  };

  const hasMentions = mentionedAgentIds.length > 0 || mentionedTeamIds.length > 0;

  return (
    <div style={{ position: "relative" }}>
      {/* @mention tags bar */}
      {hasMentions && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 6,
            padding: "4px 12px",
            flexWrap: "wrap",
          }}
        >
          <span
            style={{
              fontSize: 12,
              color: "var(--ant-color-text-secondary, #999)",
            }}
          >
            @
          </span>
          {mentionedAgentNames.map((item) => (
            <Tag
              key={`agent-${item.id}`}
              closable
              onClose={() => removeMentionedAgent(item.id)}
              color="purple"
              style={{ margin: 0 }}
            >
              {item.name}
            </Tag>
          ))}
          {mentionedTeamNames.map((item) => (
            <Tag
              key={`team-${item.id}`}
              closable
              onClose={() => removeMentionedTeam(item.id)}
              color="blue"
              style={{ margin: 0 }}
            >
              {item.name}
            </Tag>
          ))}
        </div>
      )}

      {/* @mention search panel (floating above the sender) */}
      {panelOpen && (
        <div
          ref={panelRef}
          style={{
            position: "absolute",
            bottom: "100%",
            left: 12,
            right: 12,
            zIndex: 1050,
            background: isDark ? "#262626" : "#fff",
            borderRadius: 8,
            boxShadow: isDark
              ? "0 6px 16px rgba(0,0,0,0.45)"
              : "0 6px 16px rgba(0,0,0,0.12)",
            padding: 12,
            maxHeight: 360,
            display: "flex",
            flexDirection: "column",
            border: isDark
              ? "1px solid rgba(255, 255, 255, 0.08)"
              : "none",
          }}
        >
          <Input
            ref={searchRef}
            placeholder="搜索专家或团队..."
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            style={{ marginBottom: 8 }}
            allowClear
            autoFocus
          />
          <Spin spinning={loading}>
            <Tabs
              activeKey={activeTab}
              onChange={setActiveTab}
              size="small"
              items={[
                {
                  key: "agents",
                  label: `专家 (${filteredAgents.length})`,
                  children:
                    filteredAgents.length === 0 ? (
                      <Empty
                        description="暂无匹配的专家"
                        image={Empty.PRESENTED_IMAGE_SIMPLE}
                      />
                    ) : (
                      <div style={{ maxHeight: 240, overflow: "auto" }}>
                        <List
                          dataSource={filteredAgents}
                          split={false}
                          renderItem={(agent) => (
                            <List.Item
                              key={agent.id}
                              onClick={() => handleSelectAgent(agent)}
                              style={{
                                cursor: "pointer",
                                padding: "6px 12px",
                                borderRadius: 6,
                                transition: "background 0.15s",
                              }}
                              onMouseEnter={(e) => {
                                (
                                  e.currentTarget as HTMLElement
                                ).style.background = isDark
                                  ? "#333"
                                  : "#f5f5f5";
                              }}
                              onMouseLeave={(e) => {
                                (
                                  e.currentTarget as HTMLElement
                                ).style.background = "transparent";
                              }}
                            >
                              <div
                                style={{
                                  display: "flex",
                                  alignItems: "center",
                                  gap: 8,
                                  width: "100%",
                                }}
                              >
                                <RobotOutlined
                                  style={{
                                    color: isDark
                                      ? "rgba(255, 255, 255, 0.45)"
                                      : "#999",
                                  }}
                                />
                                <div style={{ flex: 1, minWidth: 0 }}>
                                  <div
                                    style={{
                                      fontSize: 14,
                                      fontWeight: 500,
                                      color: isDark
                                        ? "rgba(255, 255, 255, 0.85)"
                                        : "rgba(0,0,0,0.88)",
                                    }}
                                  >
                                    {agent.name}
                                  </div>
                                  {agent.role && (
                                    <div
                                      style={{
                                        fontSize: 12,
                                        color: isDark
                                          ? "rgba(255, 255, 255, 0.45)"
                                          : "#999",
                                      }}
                                    >
                                      {agent.role}
                                    </div>
                                  )}
                                </div>
                              </div>
                            </List.Item>
                          )}
                        />
                      </div>
                    ),
                },
                {
                  key: "teams",
                  label: `团队 (${filteredTeams.length})`,
                  children:
                    filteredTeams.length === 0 ? (
                      <Empty
                        description="暂无匹配的团队"
                        image={Empty.PRESENTED_IMAGE_SIMPLE}
                      />
                    ) : (
                      <div style={{ maxHeight: 240, overflow: "auto" }}>
                        <List
                          dataSource={filteredTeams}
                          split={false}
                          renderItem={(team) => (
                            <List.Item
                              key={team.id}
                              onClick={() => handleSelectTeam(team)}
                              style={{
                                cursor: "pointer",
                                padding: "6px 12px",
                                borderRadius: 6,
                                transition: "background 0.15s",
                              }}
                              onMouseEnter={(e) => {
                                (
                                  e.currentTarget as HTMLElement
                                ).style.background = isDark
                                  ? "#333"
                                  : "#f5f5f5";
                              }}
                              onMouseLeave={(e) => {
                                (
                                  e.currentTarget as HTMLElement
                                ).style.background = "transparent";
                              }}
                            >
                              <div
                                style={{
                                  display: "flex",
                                  alignItems: "center",
                                  gap: 8,
                                  width: "100%",
                                }}
                              >
                                <TeamOutlined
                                  style={{
                                    color: isDark
                                      ? "rgba(255, 255, 255, 0.45)"
                                      : "#999",
                                  }}
                                />
                                <div style={{ flex: 1, minWidth: 0 }}>
                                  <div
                                    style={{
                                      fontSize: 14,
                                      fontWeight: 500,
                                      color: isDark
                                        ? "rgba(255, 255, 255, 0.85)"
                                        : "rgba(0,0,0,0.88)",
                                    }}
                                  >
                                    {team.name}
                                  </div>
                                  <div
                                    style={{
                                      fontSize: 12,
                                      color: isDark
                                        ? "rgba(255, 255, 255, 0.45)"
                                        : "#999",
                                    }}
                                  >
                                    {team.roleCount
                                      ? `${team.roleCount} 名成员`
                                      : "团队"}
                                  </div>
                                </div>
                              </div>
                            </List.Item>
                          )}
                        />
                      </div>
                    ),
                },
              ]}
            />
          </Spin>
        </div>
      )}
    </div>
  );
}
