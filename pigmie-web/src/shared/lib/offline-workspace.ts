import { openDB, type DBSchema } from "idb";
import { z } from "zod";
import type { Session } from "@supabase/supabase-js";
import { apiClient } from "./api-client";
import { supabase } from "./supabase";
import { parseAccountProfile } from "./account-profile";
import { hasSecondFactor } from "./mfa";
import {
  invalidateOfflineWorkspace,
  workspaceChanged,
  readinessInvalidated,
  readinessPrepared,
} from "./offline-workspace-storage";
export {
  invalidateOfflineWorkspace,
  WORKSPACE_CHANGED_EVENT,
} from "./offline-workspace-storage";
import {
  getPendingCollections,
  probeCollectionStorage,
  queueCollection,
  type CollectionInput,
  type CollectionOwner,
} from "./offline-queue";

const ownerSchema = z.object({
  authUserId: z.string().uuid(),
  organizationId: z.string().uuid(),
  staffId: z.string().uuid(),
});
const loanSchema = z.object({
  loanId: z.string().uuid(),
  loanCode: z.string(),
  customerName: z.string(),
  amountDue: z.number().finite().nonnegative(),
});
const snapshotSchema = z.object({
  owner: ownerSchema,
  preparedAt: z.number().finite(),
  expiresAt: z.number().finite(),
  date: z.string(),
  loans: z.array(loanSchema),
});
export type OfflineSnapshot = z.infer<typeof snapshotSchema>;
interface WorkspaceDB extends DBSchema {
  assigned: { key: string; value: OfflineSnapshot };
}
export function businessDay(now = Date.now()) {
  return new Date(now + 330 * 60_000).toISOString().slice(0, 10);
}
function sessionValid(
  session: Session | null,
  now: number,
): session is Session {
  return (
    !!session &&
    hasSecondFactor(session.access_token) &&
    !!session.expires_at &&
    session.expires_at * 1000 > now
  );
}
async function currentSession() {
  const { data, error } = await supabase.auth.getSession();
  if (error)
    throw new Error(
      "Could not verify this device session. Reconnect before recording.",
    );
  return data.session;
}
function usable(
  snapshot: OfflineSnapshot,
  session: Session | null,
  now: number,
) {
  return (
    sessionValid(session, now) &&
    snapshot.owner.authUserId === session.user.id &&
    snapshot.preparedAt <= now &&
    snapshot.expiresAt > now &&
    snapshot.expiresAt <= snapshot.preparedAt + 8 * 60 * 60_000 &&
    snapshot.date === businessDay(now)
  );
}
async function db() {
  return openDB<WorkspaceDB>("pigmie-assigned-offline", 1, {
    upgrade(database) {
      database.createObjectStore("assigned");
    },
  });
}
export async function readOfflineWorkspace(
  session: Session | null,
  now = Date.now(),
) {
  if (!sessionValid(session, now) || readinessInvalidated(session.user.id))
    return null;
  const database = await db();
  try {
    const value = await database.get("assigned", session.user.id);
    if (!value) return null;
    const snapshot = snapshotSchema.parse(value);
    return usable(snapshot, session, now) ? snapshot : null;
  } finally {
    database.close();
  }
}
export async function prepareOfflineWorkspace() {
  const session = await currentSession();
  const now = Date.now();
  if (!sessionValid(session, now) || !navigator.onLine)
    throw new Error("Connect and complete MFA before preparing offline work.");
  // Disable previous readiness before refreshing or checking the installed shell.
  await invalidateOfflineWorkspace(session.user.id);
  if (typeof window !== "undefined") {
    const registration = await navigator.serviceWorker?.getRegistration();
    if (registration?.active?.state !== "activated")
      throw new Error(
        "Reload this page while online so the offline app shell is installed, then prepare again.",
      );
  }
  const config = { expectedAuthUserId: session.user.id, timeout: 10_000 };
  const profile = parseAccountProfile(
    (await apiClient.get("/auth/me", config)).data,
    session.user.id,
  );
  if (profile.userType !== "staff" || profile.role !== "agent")
    throw new Error("Offline assigned work is available to agents only.");
  const date = businessDay(now);
  const rows = z
    .array(
      z.object({
        loanId: z.string().uuid(),
        loanCode: z.string(),
        customer: z.object({ fullName: z.string() }),
        totalRemaining: z.number().finite().nonnegative(),
      }),
    )
    .parse(
      (
        await apiClient.get("/collections/offline-assigned", {
          ...config,
          params: { date },
        })
      ).data,
    );
  const owner = {
    authUserId: session.user.id,
    organizationId: profile.organizationId,
    staffId: profile.id,
  };
  await getPendingCollections(owner);
  await probeCollectionStorage(owner);
  const current = await currentSession();
  if (!sessionValid(current, Date.now()) || current.user.id !== session.user.id)
    throw new Error("Your account changed or expired. Prepare again.");
  const snapshot: OfflineSnapshot = {
    owner,
    date,
    preparedAt: now,
    expiresAt: Math.min(
      now + 8 * 60 * 60_000,
      session.expires_at! * 1000,
      current.expires_at! * 1000,
      Date.parse(date + "T18:30:00.000Z"),
    ),
    loans: rows.map((row) => ({
      loanId: row.loanId,
      loanCode: row.loanCode,
      customerName: row.customer.fullName,
      amountDue: row.totalRemaining,
    })),
  };
  if (!usable(snapshot, current, Date.now()))
    throw new Error("Preparation expired. Reconnect and prepare again.");
  const database = await db();
  try {
    await database.put("assigned", snapshot, session.user.id);
  } finally {
    database.close();
  }
  readinessPrepared(session.user.id);
  workspaceChanged();
  // Request best-effort persistence; denial must not be represented as guaranteed durability.
  return snapshot;
}
export async function recordOfflineCollection(
  input: CollectionInput,
  expectedOwner?: CollectionOwner,
) {
  const session = await currentSession();
  const snapshot = await readOfflineWorkspace(session);
  if (
    !snapshot ||
    (expectedOwner &&
      (snapshot.owner.authUserId !== expectedOwner.authUserId ||
        snapshot.owner.organizationId !== expectedOwner.organizationId ||
        snapshot.owner.staffId !== expectedOwner.staffId)) ||
    !snapshot.loans.some((loan) => loan.loanId === input.loanId) ||
    input.collectionDate !== snapshot.date ||
    input.collectionMethod !== "cash"
  )
    throw new Error(
      "Offline readiness expired or this loan is not prepared. Reconnect and prepare again.",
    );
  if (navigator.onLine)
    throw new Error(
      "Use the connected collection workflow, or disconnect for prepared offline recording.",
    );
  const current = await currentSession();
  if (!usable(snapshot, current, Date.now()))
    throw new Error(
      "Your account changed or expired. Reconnect before recording.",
    );
  // The existing outbox transaction remains the only payment durability boundary.
  try {
    await queueCollection(input, snapshot.owner);
  } catch (error) {
    if (
      error instanceof DOMException &&
      [
        "QuotaExceededError",
        "InvalidStateError",
        "UnknownError",
        "NotReadableError",
        "SecurityError",
      ].includes(error.name)
    )
      await invalidateOfflineWorkspace(snapshot.owner.authUserId).catch(
        () => undefined,
      );
    throw error;
  }
  return { status: "pending" as const };
}
