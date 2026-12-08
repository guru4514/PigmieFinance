import { useState, useEffect, useCallback } from 'react';
import { Bell } from 'lucide-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { formatDistanceToNow } from 'date-fns';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/shared/components/ui/dropdown-menu';
import { Button } from '@/shared/components/ui/button';
import { apiClient } from '@/shared/lib/api-client';

import { urlBase64ToUint8Array } from '@/shared/lib/utils';
import { useAuth } from '@/shared/hooks/use-auth';
import { supabase } from '@/shared/lib/supabase';
import { registerBrowserPush } from '../push-registration';

export function NotificationBell() {
  const queryClient = useQueryClient();
  const { session } = useAuth();
  const authUserId = session?.user.id;
  const [open, setOpen] = useState(false);

  const { data: notifications = [] } = useQuery({
    queryKey: ['notifications'],
    queryFn: () => apiClient.notifications.getNotifications(),
    refetchOnWindowFocus: true,
  });

  const markAsReadMutation = useMutation({
    mutationFn: (id: string) => apiClient.notifications.markAsRead(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });

  const unreadCount = notifications.filter(n => !n.read).length;

  const [permissionState, setPermissionState] = useState<NotificationPermission>('default');
  const [pushState, setPushState] = useState<'idle' | 'pending' | 'ready' | 'failed'>('idle');

  const subscribeToPush = useCallback(async () => {
    if (!authUserId || !('serviceWorker' in navigator) || !('PushManager' in window)) return;
    setPushState('pending');
    try {
      const registration = await navigator.serviceWorker.ready;
      const { publicKey } = await apiClient.notifications.getVapidPublicKey();
      await registerBrowserPush({
        currentAccount: async () => (await supabase.auth.getSession()).data.session?.user.id === authUserId,
        existing: () => registration.pushManager.getSubscription(),
        create: () => registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(publicKey) }),
        save: (subscription) => apiClient.post('/notifications/subscribe', subscription, { expectedAuthUserId: authUserId }),
      });
      setPushState('ready');
    } catch (error) {
      setPushState('failed');
      throw error;
    }
  }, [authUserId]);

  useEffect(() => {
    if (!('Notification' in window)) return;
    setPermissionState(Notification.permission);
    if (Notification.permission === 'granted') {
      void subscribeToPush().catch(() => { /* In-app notifications remain available. */ });
    }
  }, [subscribeToPush]);

  const handleEnablePush = async () => {
    if (!('Notification' in window)) return;
    try {
      const permission = await Notification.requestPermission();
      setPermissionState(permission);
      if (permission === 'granted') await subscribeToPush();
    } catch { setPushState('failed'); }
  };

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
        <div className="flex items-center justify-between px-4 py-3 border-b border-border">
          <span className="font-semibold text-sm">Notifications</span>
          {unreadCount > 0 && (
            <span className="text-xs bg-indigo-500/20 text-indigo-300 px-2 py-0.5 rounded-full">
              {unreadCount} new
            </span>
          )}
        </div>
        <div className="max-h-[350px] overflow-y-auto">
          {notifications.length === 0 ? (
            <div className="p-8 text-center text-sm text-muted-foreground">No notifications</div>
          ) : (
            notifications.map((notification) => (
              <DropdownMenuItem
                key={notification.id}
                className={`flex flex-col items-start px-4 py-3 cursor-pointer border-b border-border last:border-0 rounded-none focus:bg-muted ${!notification.read ? 'bg-muted' : ''}`}
                onClick={(e) => {
                  e.preventDefault(); // keep dropdown open if preferred, or remove to close
                  if (!notification.read) {
                    markAsReadMutation.mutate(notification.id);
                  }
                }}
              >
                <div className="flex items-start gap-3 w-full">
                  <div className="mt-1 shrink-0">
                    {!notification.read ? (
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
            ))
          )}
        </div>
      </DropdownMenuContent>
      {(permissionState === 'default' || (permissionState === 'granted' && pushState === 'failed')) && (
        <DropdownMenuContent align="end" className="w-80 p-3 mt-2 border-border bg-card text-foreground">
          {pushState === 'failed' && <p className="text-xs text-muted-foreground mb-2">Browser alerts need reconnecting. Your in-app notifications remain available.</p>}
          <Button onClick={handleEnablePush} disabled={pushState === 'pending'} className="w-full bg-indigo-600 hover:bg-indigo-700 text-foreground">
            {permissionState === 'granted' ? 'Reconnect Browser Alerts' : 'Enable Push Notifications'}
          </Button>
        </DropdownMenuContent>
      )}
    </DropdownMenu>
  );
}
