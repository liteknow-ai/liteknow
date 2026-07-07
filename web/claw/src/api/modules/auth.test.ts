import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { authApi } from "./auth";

// auth.ts uses fetch directly (not the request wrapper), so mock global fetch
const authTokenMocks = vi.hoisted(() => ({
  getApiToken: vi.fn(() => "stored-token"),
  setAuthToken: vi.fn(),
}));

vi.mock("../config", () => ({
  getApiUrl: (path: string) => `/api${path}`,
  getApiToken: authTokenMocks.getApiToken,
  setAuthToken: authTokenMocks.setAuthToken,
}));

function mockFetch(status: number, body: unknown) {
  global.fetch = vi.fn().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 200 ? "OK" : "Bad Request",
    json: () => Promise.resolve(body),
    text: () =>
      Promise.resolve(typeof body === "string" ? body : JSON.stringify(body)),
  } as unknown as Response);
}

describe("authApi.login", () => {
  afterEach(() => vi.clearAllMocks());

  it("returns token and username on successful login", async () => {
    mockFetch(200, { token: "tok-123", username: "alice" });
    const result = await authApi.login("alice", "pass");
    expect(result).toEqual({ token: "tok-123", username: "alice" });
  });

  it("sends POST to /api/auth/login", async () => {
    mockFetch(200, { token: "tok", username: "alice" });
    await authApi.login("alice", "pass");
    expect(fetch).toHaveBeenCalledWith(
      "/api/auth/login",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("stores token on successful login", async () => {
    mockFetch(200, {
      code: 200,
      data: { token: "tok", user: { username: "alice" } },
    });
    await authApi.login("alice", "pass");
    expect(authTokenMocks.setAuthToken).toHaveBeenCalledWith("tok");
  });

  it("request body contains username and password", async () => {
    mockFetch(200, { token: "tok", username: "alice" });
    await authApi.login("alice", "secret");
    const body = JSON.parse((fetch as any).mock.calls[0][1].body);
    expect(body).toEqual({ username: "alice", password: "secret" });
  });

  it("throws error with detail on login failure", async () => {
    mockFetch(401, { detail: "Invalid username or password" });
    await expect(authApi.login("alice", "wrong")).rejects.toThrow(
      "Invalid username or password",
    );
  });

  it("throws default error when response has no detail", async () => {
    mockFetch(401, {});
    await expect(authApi.login("alice", "wrong")).rejects.toThrow(
      "Login failed",
    );
  });
});

describe("authApi.register", () => {
  afterEach(() => vi.clearAllMocks());

  it("returns token and username on successful registration", async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: () => Promise.resolve({ code: 200, data: null }),
      } as unknown as Response)
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: () =>
          Promise.resolve({
            code: 200,
            data: { token: "tok-new", user: { username: "bob" } },
          }),
      } as unknown as Response);
    const result = await authApi.register("bob", "pass123");
    expect(result.token).toBe("tok-new");
    expect(result.username).toBe("bob");
  });

  it("sends POST to /api/auth/register", async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: () => Promise.resolve({ code: 200, data: null }),
      } as unknown as Response)
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: () => Promise.resolve({ code: 200, data: { token: "t" } }),
      } as unknown as Response);
    await authApi.register("bob", "pass");
    expect(fetch).toHaveBeenCalledWith("/api/auth/register", expect.anything());
  });

  it("throws detail error on registration failure", async () => {
    mockFetch(409, { detail: "Username already exists" });
    await expect(authApi.register("bob", "pass")).rejects.toThrow(
      "Username already exists",
    );
  });

  it('throws "Registration failed" when response has no detail', async () => {
    mockFetch(500, {});
    await expect(authApi.register("bob", "pass")).rejects.toThrow(
      "Registration failed",
    );
  });
});

describe("authApi.getStatus", () => {
  afterEach(() => vi.clearAllMocks());

  it("returns LiteKnow auth as enabled", async () => {
    const result = await authApi.getStatus();
    expect(result).toEqual({ enabled: true, has_users: true });
  });
});

describe("authApi.updateProfile", () => {
  beforeEach(() => {
    localStorage.clear();
    authTokenMocks.getApiToken.mockReturnValue("stored-token");
  });
  afterEach(() => vi.clearAllMocks());

  it("fetches current user info from LiteKnow", async () => {
    mockFetch(200, { code: 200, data: { username: "alice" } });
    await authApi.updateProfile("oldpass", "newname");
    expect(fetch).toHaveBeenCalledWith(
      "/api/auth/info",
      expect.objectContaining({ method: "GET" }),
    );
  });

  it("returns requested username with current token", async () => {
    mockFetch(200, { code: 200, data: { username: "oldname" } });
    authTokenMocks.getApiToken.mockReturnValue("my-token");
    const result = await authApi.updateProfile("oldpass", "newname");
    expect(result).toEqual({
      token: "my-token",
      username: "newname",
      user: { username: "oldname" },
    });
  });

  it("reads token and injects Authorization header", async () => {
    mockFetch(200, { code: 200, data: { username: "alice" } });
    authTokenMocks.getApiToken.mockReturnValue("my-token");
    await authApi.updateProfile("oldpass", "newname");
    const headers = (fetch as any).mock.calls[0][1].headers;
    expect(headers.Authorization).toBe("Bearer my-token");
  });

  it("throws detail error on update failure", async () => {
    mockFetch(400, { detail: "Incorrect password" });
    await expect(authApi.updateProfile("wrong")).rejects.toThrow(
      "Incorrect password",
    );
  });
});
