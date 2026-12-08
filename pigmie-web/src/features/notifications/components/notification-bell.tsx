import { useState, useEffect, useCallback } from 'react';
import { Bell, CheckCheck } from 'lucide-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { formatDistanceToNow } from 'date-fns';
import { toast } from 'sonner';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/shared/components/ui/dropdown-menu';
import { Button } from '@/shared/components/ui/button';
import { apiClient, type Notification } from '@/shared/lib/api-client';
import { urlBase64ToUint8Array } from '@/shared/lib/utils';
import { useAuth } from '@/shared/hooks/use-auth';
import { supabase } from '@/shared/lib/supabase';
import { registerBrowserPush } from '../push-registration';
import {
  countUnreadNotifications,
  isNotificationRead,
  markAllNotificationsReadInList,
  markNotificationReadInList,
  shouldShowPushPrompt,
  type PushRegistrationState,
} from '../notification-state';

export function NotificationBell() {
  const queryClient = useQueryClient();
  const { session } = useAuth();
  const authUserId = session?.user.id;
  const [open, setOpen] = useState(false);

  const queryKey = ['notifications', authUserId] as const;

  const {
    data: notifications = [],
    isError,
    refetch,
  } = useQuery({
    queryKey,
    queryFn: () => apiClient.notifications.getNotifications(),
    enabled: Boolean(authUserId),
    refetchOnWindowFocus: true,
  });

  const markAsReadMutation = useMutation({
    mutationFn: (id: string) => apiClient.notifications.markAsRead(id),
    onSuccess: (_data, id) => {
      queryClient.setQueryData<Notification[]>(queryKey, (existing = []) =>
        markNotificationReadInList(existing, id),
      );
      void queryClient.invalidateQueries({ queryKey });
    },
    onError: () => {
      toast.error('Failed to mark notification as read');
    },
  });

  const markAllAsReadMutation = useMutation({
    mutationFn: () => apiClient.notifications.markAllAsRead(),
    onSuccess: () => {
      queryClient.setQueryData<Notification[]>(queryKey, (existing = []) =>
        markAllNotificationsReadInList(existing),
      );
      void queryClient.invalidateQueries({ queryKey });
    },
    onError: () => {
      toast.error('Failed to mark all notifications as read');
    },
  });

  const unreadCount = countUnreadNotifications(notifications);

  const [permissionState, setPermissionState] = useState<NotificationPermission>('default');
  const [pushState, setPushState] = useState<PushRegistrationState>('idle');

  const subscribeToPush = useCallback(async (): Promise<'ready' | 'disabled'> => {
    if (!authUserId || !('serviceWorker' in navigator) || !('PushManager' in window)) {
      return 'disabled';
    }
    setPushState('pending');
    try {
      const { publicKey } = await apiClient.notifications.getVapidPublicKey();
      if (!publicKey) {
        setPushState('disabled');
        return 'disabled';
      }
      const applicationServerKey = urlBase64ToUint8Array(publicKey);
      const registration = await navigator.serviceWorker.ready;
      await registerBrowserPush({
        currentAccount: async () => (await supabase.auth.getSession()).data.session?.user.id === authUserId,
        existing: () => registration.pushManager.getSubscription(),
        create: () => registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey }),
        save: (subscription) => apiClient.post('/notifications/subscribe', subscription, { expectedAuthUserId: authUserId }),
        applicationServerKey,
      });
      setPushState('ready');
      return 'ready';
    } catch (error) {
      setPushState('failed');
      throw error;
    }
  }, [authUserId]);

  useEffect(() => {
    if (!('Notification' in window)) return;
    setPermissionState(Notification.permission);
    if (Notification.permission === 'granted' && authUserId) {
      void subscribeToPush().catch(() => { /* In-app notifications remain available. */ });
    }
  }, [authUserId, subscribeToPush]);

  const handleEnablePush = async () => {
    if (!('Notification' in window)) return;
    try {
      const permission = await Notification.requestPermission();
      setPermissionState(permission);
      if (permission === 'granted') {
        const result = await subscribeToPush();
        if (result === 'disabled') {
          toast.info('Browser push alerts are disabled in this environment.');
        }
      }
    } catch {
      setPushState('failed');
    }
  };

  const showPushBanner = shouldShowPushPrompt(permissionState, pushState);

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={unreadCount > 0 ? `Notifications (${unreadCount} unread)` : 'Notifications'}
          className="text-muted-foreground hover:text-foreground relative"
        >
          <Bell className="w-5 h-5" />
          {unreadCount > 0 && (
            <span className="absolute top-2 right-2 w-2 h-2 bg-indigo-500 rounded-full"></span>
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80 p-0 border-border bg-card text-foreground">
        <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-border">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-sm">Notifications</span>
            {unreadCount > 0 && (
              <span className="text-xs bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 px-2 py-0.5 rounded-full font-medium">
                {unreadCount} new
              </span>
            )}
          </div>
          {unreadCount > 0 && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
              disabled={markAllAsReadMutation.isPending}
              onClick={() => markAllAsReadMutation.mutate()}
            >
              <CheckCheck className="w-3.5 h-3.5 mr-1" />
              Mark all read
            </Button>
          )}
        </div>
        {showPushBanner && (
          <div className="px-4 py-3 border-b border-border bg-muted/40">
            {pushState === 'failed' && (
              <p className="text-xs text-muted-foreground mb-2">
                Browser alerts need reconnecting. Your in-app notifications remain available.
              </p>
            )}
            <Button
              type="button"
              onClick={handleEnablePush}
              disabled={pushState === 'pending'}
              size="sm"
              className="w-full bg-indigo-600 hover:bg-indigo-700 text-white"
            >
              {permissionState === 'granted' ? 'Reconnect Browser Alerts' : 'Enable Push Notifications'}
            </Button>
          </div>
        )}
        <div className="max-h-[350px] overflow-y-auto">
          {isError ? (
            <div className="p-6 text-center text-sm text-muted-foreground space-y-2">
              <p>Could not load notifications.</p>
              <Button type="button" variant="outline" size="sm" onClick={() => void refetch()}>
                Retry
              </Button>
            </div>
          ) : notifications.length === 0 ? (
            <div className="p-8 text-center text-sm text-muted-foreground">No notifications</div>
          ) : (
            notifications.map((notification) => {
              const read = isNotificationRead(notification);
              return (
                <DropdownMenuItem
                  key={notification.id}
                  className={`flex flex-col items-start px-4 py-3 cursor-pointer border-b border-border last:border-0 rounded-none focus:bg-muted ${!read ? 'bg-muted/60' : ''}`}
                  onSelect={(e) => {
                    e.preventDefault();
                    if (!read && !markAsReadMutation.isPending) {
                      markAsReadMutation.mutate(notification.id);
                    }
                  }}
                >
                  <div className="flex items-start gap-3 w-full">
                    <div className="mt-1 shrink-0">
                      {!read ? (
                        <span className="block w-2 h-2 bg-indigo-500 rounded-full"></span>
                      ) : (
                        <span className="block w-2 h-2 rounded-full border border-border"></span>
                      )}
                    </div>
                    <div className="flex flex-col gap-1 w-full">
                      <span className="font-medium text-sm leading-none">{notification.title}</span>
                      <p className="text-xs text-muted-foreground line-clamp-2">{notification.message}</p>
                      <span className="text-[10px] text-muted-foreground mt-1">
                        {formatDistanceToNow(new Date(notification.createdAt), { addSuffix: true })}
                      </span>
                    </div>
                  </div>
                </DropdownMenuItem>
              );
            })
          )}
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
