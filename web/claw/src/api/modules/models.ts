import { request } from "../request";

export interface LiteKnowModel {
  id: string;
  name: string;
  type: "api" | "local";
  provider: string;
  modelName: string;
  isDefault: boolean;
}

export async function fetchEnabledModels(): Promise<LiteKnowModel[]> {
  return request<LiteKnowModel[]>("/ai/models/enabled");
}
