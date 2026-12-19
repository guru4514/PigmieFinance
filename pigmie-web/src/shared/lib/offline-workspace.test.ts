import "fake-indexeddb/auto";
import { deleteDB, openDB } from "idb";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Session } from "@supabase/supabase-js";
const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  session: vi.fn(),
}));
vi.mock("./api-client", () => ({
  apiClient: { get: mocks.get, post: mocks.post },
}));
vi.mock("./supabase", () => ({
  supabase: { auth: { getSession: mocks.session } },
}));
import {
  businessDay,
  prepareOfflineWorkspace,
  readOfflineWorkspace,
  recordOfflineCollection,
} from "./offline-workspace";
import { getPendingCollections, processSyncQueue } from "./offline-queue";
const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const now = Date.parse("2026-10-14T08:00:00Z");
let session: Session;
const profile = {
  userType: "staff",
  id: id(2),
  organizationId: id(3),
  fullName: "Synthetic agent",
  branchId: null,
  role: "agent",
  twoFactorEnabled: true,
};
const input = {
  clientGeneratedId: id(5),
  loanId: id(4),
  amount: 125.25,
  collectionDate: "2026-10-14",
  collectedAt: new Date(now).toISOString(),
  collectionMethod: "cash" as const,
};
beforeEach(async () => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
  await deleteDB("pigmie-assigned-offline");
  await deleteDB("pigmie-offline");
  vi.spyOn(Date, "now").mockReturnValue(now);
  vi.stubGlobal("navigator", { onLine: true });
  session = {
    user: { id: id(1) },
    access_token: `e30.${btoa(JSON.stringify({ aal: "aal2" }))}.test`,
    expires_at: now / 1000 + 3600,
  } as Session;
  mocks.session.mockImplementation(async () => ({ data: { session } }));
  mocks.get.mockImplementation(async (url: string) => ({
    data:
      url === "/auth/me"
        ? profile
        : [
            {
              loanId: id(4),
              loanCode: "SYN-1",
              customer: {
                fullName: "Synthetic borrower",
                phone: "not persisted",
                address: "not persisted",
              },
              totalRemaining: 125.25,
            },
          ],
  }));
});
describe("bounded assigned offline workspace", () => {
  it("caps a long-lived session at eight hours", async () => {
    session.expires_at = now / 1000 + 86400;
    expect((await prepareOfflineWorkspace()).expiresAt).toBe(
      now + 8 * 3600_000,
    );
  });
  it("reports unreadable storage instead of empty readiness", async () => {
    await prepareOfflineWorkspace();
    const database = await openDB("pigmie-assigned-offline");
    const prototype = Object.getPrototypeOf(
      database.transaction("assigned").objectStore("assigned"),
    );
    database.close();
    vi.spyOn(prototype, "get").mockImplementation(() => {
      throw new DOMException("Synthetic read failure", "UnknownError");
    });
    await expect(readOfflineWorkspace(session)).rejects.toThrow("read failure");
  });
  it("commits minimal data and preserves it through reopening database handles", async () => {
    const snapshot = await prepareOfflineWorkspace();
    expect(await readOfflineWorkspace(session)).toEqual(snapshot);
    expect(snapshot.expiresAt).toBe(now + 3600_000);
    expect(JSON.stringify(snapshot)).not.toMatch(/phone|address|access_token/);
    expect(await getPendingCollections(snapshot.owner)).toEqual([]);
  });
  it("isolates account switching and restores the original account", async () => {
    const snapshot = await prepareOfflineWorkspace();
    expect(
      await readOfflineWorkspace({
        ...session,
        user: { ...session.user, id: id(9) },
      }),
    ).toBeNull();
    expect(await readOfflineWorkspace(session)).toEqual(snapshot);
  });
  it.each(["expired", "mfa", "signedout", "clockback", "nextday"])(
    "blocks %s access without deleting saved work",
    async (kind) => {
      const snapshot = await prepareOfflineWorkspace();
      vi.stubGlobal("navigator", { onLine: false });
      await recordOfflineCollection(input);
      const changed =
        kind === "expired"
          ? { ...session, expires_at: now / 1000 }
          : kind === "mfa"
            ? { ...session, access_token: "bad" }
            : kind === "signedout"
              ? null
              : session;
      const clock =
        kind === "clockback"
          ? now - 1
          : kind === "nextday"
            ? now + 86400_000
            : now;
      expect(await readOfflineWorkspace(changed, clock)).toBeNull();
      expect(
        (await getPendingCollections(snapshot.owner))[0].clientGeneratedId,
      ).toBe(input.clientGeneratedId);
    },
  );
  it("caps preparation at Indian midnight", async () => {
    const late = Date.parse("2026-10-14T18:00:00Z");
    vi.mocked(Date.now).mockReturnValue(late);
    session.expires_at = late / 1000 + 3600;
    expect((await prepareOfflineWorkspace()).expiresAt).toBe(
      Date.parse("2026-10-14T18:30:00Z"),
    );
    expect(businessDay(Date.parse("2026-10-14T18:30:00Z"))).toBe("2026-10-15");
  });
  it("rejects accountant preparation and malformed due data", async () => {
    mocks.get.mockResolvedValueOnce({
      data: { ...profile, role: "accountant" },
    });
    await expect(prepareOfflineWorkspace()).rejects.toThrow("agents only");
    mocks.get
      .mockResolvedValueOnce({ data: profile })
      .mockResolvedValueOnce({ data: "<html>fallback</html>" });
    await expect(prepareOfflineWorkspace()).rejects.toThrow();
    expect(await readOfflineWorkspace(session)).toBeNull();
  });
  it("rejects an account change during preparation", async () => {
    mocks.session
      .mockResolvedValueOnce({ data: { session } })
      .mockResolvedValueOnce({
        data: { session: { ...session, user: { id: id(9) } } },
      });
    await expect(prepareOfflineWorkspace()).rejects.toThrow("changed");
    expect(await readOfflineWorkspace(session)).toBeNull();
  });
  it("preserves identifiers and transactionally rejects two simultaneous payments for one loan", async () => {
    const snapshot = await prepareOfflineWorkspace();
    vi.stubGlobal("navigator", { onLine: false });
    const outcomes = await Promise.allSettled([
      recordOfflineCollection(input),
      recordOfflineCollection({ ...input, clientGeneratedId: id(6) }),
    ]);
    expect(
      outcomes.filter((result) => result.status === "fulfilled"),
    ).toHaveLength(1);
    const rows = await getPendingCollections(snapshot.owner);
    expect(rows).toHaveLength(1);
    expect([id(5), id(6)]).toContain(rows[0].clientGeneratedId);
    expect(mocks.post).not.toHaveBeenCalled();
  });
  it("rejects unprepared loans, changed dates, noncash and connected capture", async () => {
    await prepareOfflineWorkspace();
    await expect(recordOfflineCollection(input)).rejects.toThrow("connected");
    vi.stubGlobal("navigator", { onLine: false });
    for (const forged of [
      { ...input, loanId: id(9) },
      { ...input, collectionDate: "2026-10-15" },
      { ...input, collectionMethod: "cheque" as const },
    ])
      await expect(recordOfflineCollection(forged)).rejects.toThrow(
        "not prepared",
      );
  });
  it("retains a reassignment conflict and invalidates readiness on server denial", async () => {
    const snapshot = await prepareOfflineWorkspace();
    vi.stubGlobal("navigator", { onLine: false });
    await recordOfflineCollection(input);
    vi.stubGlobal("navigator", { onLine: true });
    mocks.post.mockRejectedValue({
      response: {
        status: 403,
        data: { message: "Loan is no longer assigned" },
      },
    });
    expect((await processSyncQueue(snapshot.owner)).synced).toBe(0);
    expect(await readOfflineWorkspace(session)).toBeNull();
    const rows = await getPendingCollections(snapshot.owner);
    expect(rows[0]).toMatchObject({
      ...input,
      lastError: "Loan is no longer assigned",
    });
  });
  it("retains conflicts without treating them as acknowledgement", async () => {
    const snapshot = await prepareOfflineWorkspace();
    vi.stubGlobal("navigator", { onLine: false });
    await recordOfflineCollection(input);
    vi.stubGlobal("navigator", { onLine: true });
    mocks.post.mockRejectedValue({
      response: { status: 409, data: { message: "Review required" } },
    });
    await processSyncQueue(snapshot.owner);
    expect((await getPendingCollections(snapshot.owner))[0].lastError).toBe(
      "Review required",
    );
    expect(await readOfflineWorkspace(session)).not.toBeNull();
  });
  it("fails preparation on a storage write failure instead of reporting ready", async () => {
    await prepareOfflineWorkspace();
    const database = await openDB("pigmie-assigned-offline");
    const prototype = Object.getPrototypeOf(
      database.transaction("assigned", "readwrite").objectStore("assigned"),
    );
    database.close();
    vi.spyOn(prototype, "put").mockImplementation(() => {
      throw new DOMException("Synthetic quota", "QuotaExceededError");
    });
    await expect(prepareOfflineWorkspace()).rejects.toThrow("quota");
    expect(await readOfflineWorkspace(session)).toBeNull();
  });
  it("does not claim a payment was saved when the outbox write fails", async () => {
    const snapshot = await prepareOfflineWorkspace();
    vi.stubGlobal("navigator", { onLine: false });
    const database = await openDB("pigmie-offline");
    const prototype = Object.getPrototypeOf(
      database
        .transaction("pending-collections", "readwrite")
        .objectStore("pending-collections"),
    );
    database.close();
    vi.spyOn(prototype, "add").mockImplementation(() => {
      throw new DOMException("Synthetic disk failure", "QuotaExceededError");
    });
    await expect(recordOfflineCollection(input)).rejects.toThrow(
      "disk failure",
    );
    expect(await readOfflineWorkspace(session)).toBeNull();
    expect(await getPendingCollections(snapshot.owner)).toEqual([]);
    expect(mocks.post).not.toHaveBeenCalled();
  });
  it("invalidates preparation after revoked-session denial without sending payments", async () => {
    const snapshot = await prepareOfflineWorkspace();
    vi.stubGlobal("navigator", { onLine: false });
    await recordOfflineCollection(input);
    vi.stubGlobal("navigator", { onLine: true });
    mocks.get.mockRejectedValue({
      response: { status: 401, data: { message: "Session revoked" } },
    });
    await expect(processSyncQueue(snapshot.owner)).rejects.toMatchObject({
      response: { status: 401 },
    });
    expect(await readOfflineWorkspace(session)).toBeNull();
    expect(await getPendingCollections(snapshot.owner)).toHaveLength(1);
    expect(mocks.post).not.toHaveBeenCalled();
  });
});

describe("Connected-form mutation durability while offline", () => {
  it("runs offline immediately, commits before success and survives reopening storage", async () => {
    const { MutationObserver, QueryClient, onlineManager } =
      await import("@tanstack/react-query");
    const { collectionSubmissionOptions } =
      await import("../../features/collections/lib/collection-submission");
    const prepared = await prepareOfflineWorkspace();
    vi.stubGlobal("navigator", { onLine: false });
    onlineManager.setOnline(false);
    const client = new QueryClient();
    try {
      const mutation = new MutationObserver(
        client,
        collectionSubmissionOptions(prepared.owner),
      );
      expect(await mutation.mutate(input)).toEqual({ status: "pending" });
      expect(mutation.getCurrentResult().isPaused).toBe(false);
      client.clear();
      const rows = await getPendingCollections(prepared.owner);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ ...input, owner: prepared.owner });
      expect(mocks.post).not.toHaveBeenCalled();
    } finally {
      onlineManager.setOnline(true);
      client.clear();
    }
  });
  it("rejects an outbox write failure without claiming a provisional save", async () => {
    const { MutationObserver, QueryClient, onlineManager } =
      await import("@tanstack/react-query");
    const { collectionSubmissionOptions } =
      await import("../../features/collections/lib/collection-submission");
    const prepared = await prepareOfflineWorkspace();
    vi.stubGlobal("navigator", { onLine: false });
    onlineManager.setOnline(false);
    const client = new QueryClient();
    vi.spyOn(IDBObjectStore.prototype, "add").mockImplementationOnce(() => {
      throw new DOMException("Synthetic outbox full", "QuotaExceededError");
    });
    try {
      const mutation = new MutationObserver(
        client,
        collectionSubmissionOptions(prepared.owner),
      );
      await expect(mutation.mutate(input)).rejects.toThrow(
        "Synthetic outbox full",
      );
      expect(await getPendingCollections(prepared.owner)).toHaveLength(0);
      expect(await readOfflineWorkspace(session)).toBeNull();
      expect(mocks.post).not.toHaveBeenCalled();
    } finally {
      onlineManager.setOnline(true);
      client.clear();
    }
  });
  it("refuses unprepared offline capture rather than pausing or claiming saved", async () => {
    const { MutationObserver, QueryClient, onlineManager } =
      await import("@tanstack/react-query");
    const { collectionSubmissionOptions } =
      await import("../../features/collections/lib/collection-submission");
    const owner = {
      authUserId: id(1),
      staffId: profile.id,
      organizationId: profile.organizationId,
    };
    vi.stubGlobal("navigator", { onLine: false });
    onlineManager.setOnline(false);
    const client = new QueryClient();
    try {
      const mutation = new MutationObserver(
        client,
        collectionSubmissionOptions(owner),
      );
      await expect(mutation.mutate(input)).rejects.toThrow(
        "Offline readiness expired",
      );
      expect(await getPendingCollections(owner)).toHaveLength(0);
      expect(mocks.post).not.toHaveBeenCalled();
    } finally {
      onlineManager.setOnline(true);
      client.clear();
    }
  });
  it("refuses a stale form owner after account switching without writing under either account", async () => {
    const prepared = await prepareOfflineWorkspace();
    vi.stubGlobal("navigator", { onLine: false });
    await expect(
      recordOfflineCollection(input, { ...prepared.owner, authUserId: id(99) }),
    ).rejects.toThrow("Offline readiness expired");
    expect(await getPendingCollections(prepared.owner)).toHaveLength(0);
  });
});
