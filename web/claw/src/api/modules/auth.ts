import { getApiUrl, getApiToken, setAuthToken } from "../config";
import { unwrapLiteKnowResult } from "./liteknow";

export interface LoginResponse {
  token: string;
  username: string;
  message?: string;
  refreshToken?: string;
  user?: {
    id?: number | string;
    username?: string;
    nickname?: string;
    avatar?: string;
    roleCode?: string;
  };
}

export interface AuthStatusResponse {
  enabled: boolean;
  has_users: boolean;
}

export const authApi = {
  login: async (username: string, password: string): Promise<LoginResponse> => {
    const res = await fetch(getApiUrl("/auth/login"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.msg || err.detail || "Login failed");
    }
    const data = unwrapLiteKnowResult<LoginResponse>(await res.json());
    if (data.token) setAuthToken(data.token);
    return {
      ...data,
      username: data.user?.username || username,
    };
  },

  register: async (
    username: string,
    password: string,
  ): Promise<LoginResponse> => {
    const res = await fetch(getApiUrl("/auth/register"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.msg || err.detail || "Registration failed");
    }
    await res.json().catch(() => ({}));
    return authApi.login(username, password);
  },

  getStatus: async (): Promise<AuthStatusResponse> => {
    return { enabled: true, has_users: true };
  },

  verify: async (): Promise<boolean> => {
    const token = getApiToken();
    if (!token) return false;
    const res = await fetch(getApiUrl("/auth/info"), {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return false;
    unwrapLiteKnowResult(await res.json());
    return true;
  },

  changePassword: async (
    currentPassword: string,
    newPassword: string,
  ): Promise<void> => {
    const token = getApiToken();
    const res = await fetch(getApiUrl("/auth/change-password"), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ currentPassword, newPassword }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.msg || err.detail || "修改密码失败");
    }
    unwrapLiteKnowResult(await res.json());
  },
};
