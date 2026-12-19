import { openDB } from "idb";
export const WORKSPACE_CHANGED_EVENT = "pigmie:offline-workspace-changed";
const invalidatedAccounts = new Set<string>();
export function readinessInvalidated(authUserId: string) {
  return invalidatedAccounts.has(authUserId);
}
export function readinessPrepared(authUserId: string) {
  invalidatedAccounts.delete(authUserId);
}
export function workspaceChanged() {
  if (typeof window !== "undefined")
    window.dispatchEvent(new Event(WORKSPACE_CHANGED_EVENT));
  if (typeof BroadcastChannel !== "undefined") {
    const channel = new BroadcastChannel(WORKSPACE_CHANGED_EVENT);
    channel.postMessage("changed");
    channel.close();
  }
}
/** Readiness only; this never deletes or changes payment outbox data. */
export async function invalidateOfflineWorkspace(authUserId: string) {
  invalidatedAccounts.add(authUserId);
  const database = await openDB("pigmie-assigned-offline", 1, {
    upgrade(db) {
      db.createObjectStore("assigned");
    },
  });
  try {
    await database.delete("assigned", authUserId);
  } finally {
    database.close();
    workspaceChanged();
  }
}
