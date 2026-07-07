import { Tabs, Input, List, Spin, Empty, Tag } from "antd";
import {
  TeamOutlined,
  RobotOutlined,
} from "@ant-design/icons";
import { useEffect, useState, useMemo } from "react";
import { useDispatchStore } from "../../stores/dispatchStore";
import type { RoutableAgent, RoutableTeam } from "../../stores/dispatchStore";
import { routingApi } from "../../api/modules/routing";
import styles from "./index.module.less";

interface DispatchSelectorProps {
  sessionId?: string;
  onSelect?: () => void;
}

export default function DispatchSelector({
  sessionId,
  onSelect,
}: DispatchSelectorProps) {
  const {
    currentRoute,
    routableAgents,
    routableTeams,
    setRoutableResources,
    setRoute,
  } = useDispatchStore();
  const [loading, setLoading] = useState(false);
  const [searchText, setSearchText] = useState("");
  const [activeTab, setActiveTab] = useState("agents");

  useEffect(() => {
    if (routableAgents.length === 0 && routableTeams.length === 0) {
      loadResources();
    }
  }, []);

  const loadResources = async () => {
    setLoading(true);
    try {
      const data = await routingApi.getTargets();
      setRoutableResources(data.agents || [], data.teams || []);
    } catch (err) {
      console.error("Failed to load routable resources:", err);
    } finally {
      setLoading(false);
    }
  };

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

  const handleSelect = async (
    type: "agent" | "team",
    id: number,
    name: string,
  ) => {
    // 更新本地路由状态
    setRoute({
      type,
      targetId: id,
      targetName: name,
      pinned: true,
    });

    // 如果有活跃会话，调用 reroute API
    if (sessionId) {
      try {
        await routingApi.switchTarget(sessionId, type, id);
      } catch (err) {
        console.error("Reroute failed:", err);
      }
    }

    onSelect?.();
  };

  const isActive = (type: string, id: number) =>
    currentRoute?.type === type && currentRoute?.targetId === id;

  const renderAgentItem = (agent: RoutableAgent) => {
    const active = isActive("agent", Number(agent.id));
    return (
      <List.Item
        key={agent.id}
        onClick={() =>
          handleSelect("agent", Number(agent.id), agent.name || "")
        }
        className={`${styles.listItem} ${active ? styles.listItemActive : ""}`}
      >
        <div className={styles.itemContent}>
          <RobotOutlined className={styles.itemIcon} />
          <div className={styles.itemInfo}>
            <div className={styles.itemTitle}>
              {agent.name}
              {active && <Tag className={styles.activeTag} color="blue">当前</Tag>}
            </div>
            {agent.role && (
              <div className={styles.itemSubtitle}>{agent.role}</div>
            )}
          </div>
        </div>
      </List.Item>
    );
  };

  const renderTeamItem = (team: RoutableTeam) => {
    const active = isActive("team", team.id);
    return (
      <List.Item
        key={team.id}
        onClick={() => handleSelect("team", team.id, team.name || "")}
        className={`${styles.listItem} ${active ? styles.listItemActive : ""}`}
      >
        <div className={styles.itemContent}>
          <TeamOutlined className={styles.itemIcon} />
          <div className={styles.itemInfo}>
            <div className={styles.itemTitle}>
              {team.name}
              {active && <Tag className={styles.activeTag} color="blue">当前</Tag>}
            </div>
            <div className={styles.itemSubtitle}>
              {team.roleCount ? `${team.roleCount} 名成员` : "团队"}
            </div>
          </div>
        </div>
      </List.Item>
    );
  };

  return (
    <div className={styles.container}>
      <Input.Search
        placeholder="搜索专家或团队..."
        value={searchText}
        onChange={(e) => setSearchText(e.target.value)}
        className={styles.searchInput}
        allowClear
      />
      <Spin spinning={loading}>
        <Tabs
          activeKey={activeTab}
          onChange={setActiveTab}
          className={styles.tabs}
          items={[
            {
              key: "agents",
              label: `专家 (${filteredAgents.length})`,
              children: filteredAgents.length === 0 ? (
                <Empty
                  description="暂无匹配的专家"
                  image={Empty.PRESENTED_IMAGE_SIMPLE}
                />
              ) : (
                <List
                  dataSource={filteredAgents}
                  renderItem={renderAgentItem}
                  className={styles.list}
                  split={false}
                />
              ),
            },
            {
              key: "teams",
              label: `团队 (${filteredTeams.length})`,
              children: filteredTeams.length === 0 ? (
                <Empty
                  description="暂无匹配的团队"
                  image={Empty.PRESENTED_IMAGE_SIMPLE}
                />
              ) : (
                <List
                  dataSource={filteredTeams}
                  renderItem={renderTeamItem}
                  className={styles.list}
                  split={false}
                />
              ),
            },
          ]}
        />
      </Spin>
    </div>
  );
}
