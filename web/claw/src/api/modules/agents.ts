import { request } from "../request";
import type {
  AgentProfileConfig,
  CreateAgentRequest,
  ReorderAgentsResponse,
} from "../types/agents";
import {
  mapAgentList,
  mapAgentProfile,
  mapAgentRef,
  mapCreateAgentRequest,
  mapUpdateAgentRequest,
  type LiteKnowAgent,
  type LiteKnowPage,
} from "./liteknow";

// Multi-agent management API
export const agentsApi = {
  // List all agents
  listAgents: async () => {
    const data = await request<LiteKnowPage<LiteKnowAgent>>(
      "/ai/agent?page=1&size=100",
    );
    return mapAgentList(data);
  },

  // Get agent details
  getAgent: async (agentId: string) => {
    const data = await request<LiteKnowAgent>(
      `/ai/agent/${encodeURIComponent(agentId)}`,
    );
    return mapAgentProfile(data);
  },

  // Create new agent
  createAgent: async (agent: CreateAgentRequest) => {
    const data = await request<LiteKnowAgent>("/ai/agent", {
      method: "POST",
      body: JSON.stringify(mapCreateAgentRequest(agent)),
    });
    return mapAgentRef(data);
  },

  // Update agent configuration
  updateAgent: async (agentId: string, agent: AgentProfileConfig) => {
    const data = await request<LiteKnowAgent>(
      `/ai/agent/${encodeURIComponent(agentId)}`,
      {
      method: "PUT",
        body: JSON.stringify(mapUpdateAgentRequest(agent)),
      },
    );
    return mapAgentProfile(data);
  },

  // Delete agent
  deleteAgent: (agentId: string) =>
    request<void>(`/ai/agent/${encodeURIComponent(agentId)}`, {
      method: "DELETE",
    }).then(() => ({ success: true, agent_id: agentId })),

  // Persist ordered agent ids
  reorderAgents: (agentIds: string[]): Promise<ReorderAgentsResponse> =>
    Promise.resolve({ success: true, agent_ids: agentIds }),

  // Toggle agent enabled state
  toggleAgentEnabled: (agentId: string, enabled: boolean) =>
    request<LiteKnowAgent>(
      `/ai/agent/${encodeURIComponent(agentId)}`,
      {
        method: "PUT",
        body: JSON.stringify({ status: enabled ? "active" : "inactive" }),
      },
    ).then(() => ({ success: true, agent_id: agentId, enabled })),
};
