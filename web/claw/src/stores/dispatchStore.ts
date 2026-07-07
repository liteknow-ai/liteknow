import { create } from "zustand";

/**
 * 当前路由目标信息
 */
export interface RouteInfo {
  type: "agent" | "team" | "default" | null;
  targetId: number | null;
  targetName: string | null;
  confidence?: number;
  pinned?: boolean;
  state?: string;
}

/**
 * 可路由资源
 */
export interface RoutableAgent {
  id: string;
  name: string;
  role?: string;
  description?: string;
  enabled?: boolean;
}

export interface RoutableTeam {
  id: number;
  name: string;
  type?: string;
  roleCount?: number;
}

interface DispatchStore {
  /** 当前路由信息 */
  currentRoute: RouteInfo | null;
  /** 可路由的专家列表 */
  routableAgents: RoutableAgent[];
  /** 可路由的团队列表 */
  routableTeams: RoutableTeam[];
  /** 加载状态 */
  loading: boolean;
  /** @提及的专家 ID 列表 */
  mentionedAgentIds: number[];
  /** @提及的团队 ID 列表 */
  mentionedTeamIds: number[];

  setRoute: (route: RouteInfo | null) => void;
  setRoutableResources: (agents: RoutableAgent[], teams: RoutableTeam[]) => void;
  setLoading: (loading: boolean) => void;
  clearRoute: () => void;
  addMentionedAgent: (agentId: number) => void;
  addMentionedTeam: (teamId: number) => void;
  clearMentions: () => void;
  removeMentionedAgent: (agentId: number) => void;
  removeMentionedTeam: (teamId: number) => void;
}

export const useDispatchStore = create<DispatchStore>((set) => ({
  currentRoute: null,
  routableAgents: [],
  routableTeams: [],
  loading: false,
  mentionedAgentIds: [],
  mentionedTeamIds: [],

  setRoute: (route) => set({ currentRoute: route }),

  setRoutableResources: (agents, teams) =>
    set({ routableAgents: agents, routableTeams: teams }),

  setLoading: (loading) => set({ loading }),

  clearRoute: () =>
    set({
      currentRoute: null,
      mentionedAgentIds: [],
      mentionedTeamIds: [],
    }),

  addMentionedAgent: (agentId) =>
    set((state) => ({
      mentionedAgentIds: state.mentionedAgentIds.includes(agentId)
        ? state.mentionedAgentIds
        : [...state.mentionedAgentIds, agentId],
    })),

  addMentionedTeam: (teamId) =>
    set((state) => ({
      mentionedTeamIds: state.mentionedTeamIds.includes(teamId)
        ? state.mentionedTeamIds
        : [...state.mentionedTeamIds, teamId],
    })),

  clearMentions: () => set({ mentionedAgentIds: [], mentionedTeamIds: [] }),

  removeMentionedAgent: (agentId) =>
    set((state) => ({
      mentionedAgentIds: state.mentionedAgentIds.filter((id) => id !== agentId),
    })),

  removeMentionedTeam: (teamId) =>
    set((state) => ({
      mentionedTeamIds: state.mentionedTeamIds.filter((id) => id !== teamId),
    })),
}));
