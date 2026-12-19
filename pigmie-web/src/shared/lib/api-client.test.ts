import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AxiosAdapter } from "axios";

const mocks = vi.hoisted(() => ({ getSession: vi.fn() }));
vi.mock("./supabase", () => ({
  supabase: { auth: { getSession: mocks.getSession } },
}));
import { apiClient } from "./api-client";

beforeEach(() => {
  mocks.getSession.mockResolvedValue({
    data: {
      session: { user: { id: "account-a" }, access_token: "test-token" },
    },
  });
});

describe("account-bound API requests", () => {
  it("does not send an outbox request using a different account’s token", async () => {
    const adapter = vi.fn<AxiosAdapter>();
    await expect(
      apiClient.post(
        "/collections",
        {},
        { expectedAuthUserId: "account-b", adapter },
      ),
    ).rejects.toThrow("Your account changed");
    expect(adapter).not.toHaveBeenCalled();
  });

  it("does not send an account-bound request after logout", async () => {
    mocks.getSession.mockResolvedValue({ data: { session: null } });
    const adapter = vi.fn<AxiosAdapter>();
    await expect(
      apiClient.post(
        "/collections",
        {},
        { expectedAuthUserId: "account-a", adapter },
      ),
    ).rejects.toThrow("Your account changed");
    expect(adapter).not.toHaveBeenCalled();
  });

  it("uses the current token for the matching account", async () => {
    const adapter = vi
      .fn<AxiosAdapter>()
      .mockImplementation(async (config) => ({
        data: {},
        status: 200,
        statusText: "OK",
        headers: {},
        config,
      }));
    await apiClient.post(
      "/collections",
      {},
      { expectedAuthUserId: "account-a", adapter },
    );
    expect(adapter.mock.calls[0][0].headers.Authorization).toBe(
      "Bearer test-token",
    );
  });
});

describe("notifications API client contracts", () => {
  it("normalizes notification isRead status and supports read fallback", async () => {
    const adapter = vi
      .fn<AxiosAdapter>()
      .mockImplementation(async (config) => ({
        data: {
          data: [
            { id: "n1", title: "A", message: "M1", isRead: true, createdAt: "2026-12-08T00:00:00Z", type: "loan_approved" },
            { id: "n2", title: "B", message: "M2", isRead: false, createdAt: "2026-12-08T00:00:00Z", type: "loan_disbursed" },
            { id: "n3", title: "C", message: "M3", read: true, createdAt: "2026-12-08T00:00:00Z", type: "legacy" },
          ],
        },
        status: 200,
        statusText: "OK",
        headers: {},
        config,
      }));
    apiClient.defaults.adapter = adapter;
    try {
      const result = await apiClient.notifications.getNotifications();
      expect(result.map((item) => ({ id: item.id, isRead: item.isRead }))).toEqual([
        { id: "n1", isRead: true },
        { id: "n2", isRead: false },
        { id: "n3", isRead: true },
      ]);
    } finally {
      delete apiClient.defaults.adapter;
    }
  });

  it("posts push unsubscribe payloads to /notifications/unsubscribe", async () => {
    const adapter = vi
      .fn<AxiosAdapter>()
      .mockImplementation(async (config) => ({
        data: { success: true },
        status: 200,
        statusText: "OK",
        headers: {},
        config,
      }));
    apiClient.defaults.adapter = adapter;
    try {
      const payload = {
        endpoint: "https://fcm.googleapis.com/fcm/send/synthetic",
        keys: { p256dh: "p", auth: "a" },
      };
      await expect(apiClient.notifications.unsubscribe(payload)).resolves.toEqual({ success: true });
      expect(adapter.mock.calls[0][0].url).toBe("/notifications/unsubscribe");
    } finally {
      delete apiClient.defaults.adapter;
    }
  });
});
