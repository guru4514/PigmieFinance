import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { unregisterBrowserPush } from '../../features/notifications/push-registration';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function urlBase64ToUint8Array(base64String: string) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding)
    .replace(/-/g, '+')
    .replace(/_/g, '/');

  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);

  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

/** Extract a safe human-readable error message from Axios/NestJS/standard errors. */
export function extractApiErrorMessage(error: unknown, fallback: string): string {
  if (typeof error === 'object' && error !== null && 'response' in error) {
    const response = (
      error as {
        response?: {
          data?: {
            error?: { message?: unknown };
            message?: unknown;
          };
        };
      }
    ).response;
    const raw = response?.data?.error?.message ?? response?.data?.message;
    if (typeof raw === 'string' && raw.trim()) {
      return raw.trim();
    }
    if (Array.isArray(raw)) {
      const joined = raw
        .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
        .join(', ');
      if (joined) return joined;
    }
  }
  if (error instanceof Error && error.message.trim()) {
    return error.message.trim();
  }
  return fallback;
}

export interface LogoutPushCleanupDeps {
  getRegistration?: () => Promise<
    | {
        pushManager?: {
          getSubscription: () => Promise<{
            endpoint: string;
            toJSON(): PushSubscriptionJSON;
            unsubscribe(): Promise<boolean>;
          } | null>;
        };
      }
    | undefined
  >;
  unsubscribeServer?: (subscription: PushSubscriptionJSON) => Promise<unknown>;
  signOut?: () => Promise<unknown>;
  timeoutMs?: number;
}

/**
 * Unregisters browser & server push subscriptions on a best-effort bounded timer
 * before signing out so push or network errors never block logout.
 */
export async function signOutWithPushCleanup(
  deps: LogoutPushCleanupDeps = {},
): Promise<void> {
  const timeoutMs = deps.timeoutMs ?? 2000;
  const getRegistration =
    deps.getRegistration ??
    (typeof navigator !== 'undefined' &&
    'serviceWorker' in navigator &&
    typeof window !== 'undefined' &&
    'PushManager' in window
      ? () => navigator.serviceWorker.getRegistration()
      : undefined);
  const unsubscribeServer =
    deps.unsubscribeServer ??
    (async (subscription: PushSubscriptionJSON) => {
      const { apiClient } = await import('./api-client');
      return apiClient.notifications.unsubscribe(subscription);
    });
  const signOut =
    deps.signOut ??
    (async () => {
      const { supabase } = await import('./supabase');
      return supabase.auth.signOut();
    });

  try {
    if (getRegistration) {
      let timerId: ReturnType<typeof setTimeout> | undefined;
      const cleanup = (async () => {
        const registration = await getRegistration();
        const pushManager = registration?.pushManager;
        if (!pushManager) return;
        await unregisterBrowserPush({
          existing: () => pushManager.getSubscription(),
          remove: unsubscribeServer,
        });
      })();
      // Prevent unhandled rejection if timeout resolves first.
      void cleanup.catch(() => undefined);
      await Promise.race([
        cleanup,
        new Promise<void>((resolve) => {
          timerId = setTimeout(resolve, timeoutMs);
        }),
      ]);
      if (timerId !== undefined) clearTimeout(timerId);
    }
  } catch {
    // Non-blocking: sign-out must always proceed even when push cleanup fails.
  } finally {
    await signOut();
  }
}
