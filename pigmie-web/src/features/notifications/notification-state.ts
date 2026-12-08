import type { Notification } from '@/shared/lib/api-client';

export type PushRegistrationState = 'idle' | 'pending' | 'ready' | 'failed' | 'disabled';

export function isNotificationRead(notification: Pick<Notification, 'isRead' | 'read'>): boolean {
  return Boolean(notification.isRead ?? notification.read);
}

export function countUnreadNotifications(
  notifications: ReadonlyArray<Pick<Notification, 'isRead' | 'read'>>,
): number {
  return notifications.filter((notification) => !isNotificationRead(notification)).length;
}

export function markNotificationReadInList(
  notifications: ReadonlyArray<Notification>,
  id: string,
): Notification[] {
  return notifications.map((notification) =>
    notification.id === id
      ? {
          ...notification,
          isRead: true,
          ...(notification.read !== undefined ? { read: true } : {}),
        }
      : notification,
  );
}

export function markAllNotificationsReadInList(
  notifications: ReadonlyArray<Notification>,
): Notification[] {
  return notifications.map((notification) =>
    isNotificationRead(notification)
      ? notification
      : {
          ...notification,
          isRead: true,
          ...(notification.read !== undefined ? { read: true } : {}),
        },
  );
}

export function shouldShowPushPrompt(
  permissionState: NotificationPermission,
  pushState: PushRegistrationState,
): boolean {
  if (pushState === 'disabled') return false;
  return permissionState === 'default' || (permissionState === 'granted' && pushState === 'failed');
}
