import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Notification } from '@/shared/lib/api-client';
import {
  countUnreadNotifications,
  isNotificationRead,
  markAllNotificationsReadInList,
  markNotificationReadInList,
  shouldShowPushPrompt,
} from './notification-state';

const sampleNotifications: Notification[] = [
  {
    id: 'n1',
    title: 'Loan Approved',
    message: 'Loan LN-1 approved',
    isRead: false,
    createdAt: '2026-12-08T00:00:00.000Z',
    type: 'loan_approved',
  },
  {
    id: 'n2',
    title: 'Loan Disbursed',
    message: 'Loan LN-2 disbursed',
    isRead: true,
    createdAt: '2026-12-08T01:00:00.000Z',
    type: 'loan_disbursed',
  },
];

describe('Notification read state contracts', () => {
  it('reads isRead accurately and counts unread notifications', () => {
    expect(isNotificationRead(sampleNotifications[0])).toBe(false);
    expect(isNotificationRead(sampleNotifications[1])).toBe(true);
    expect(countUnreadNotifications(sampleNotifications)).toBe(1);
    expect(
      isNotificationRead({ isRead: undefined as unknown as boolean, read: true }),
    ).toBe(true);
  });

  it('updates cached notifications for single and bulk mark-read actions', () => {
    const singleUpdated = markNotificationReadInList(sampleNotifications, 'n1');
    expect(countUnreadNotifications(singleUpdated)).toBe(0);
    expect(singleUpdated[0].isRead).toBe(true);

    const allUpdated = markAllNotificationsReadInList(sampleNotifications);
    expect(countUnreadNotifications(allUpdated)).toBe(0);
    expect(allUpdated.every((item) => item.isRead)).toBe(true);
  });

  it('suppresses push prompts when disabled (staging) and shows prompt only when actionable', () => {
    expect(shouldShowPushPrompt('default', 'disabled')).toBe(false);
    expect(shouldShowPushPrompt('granted', 'disabled')).toBe(false);
    expect(shouldShowPushPrompt('default', 'idle')).toBe(true);
    expect(shouldShowPushPrompt('granted', 'failed')).toBe(true);
    expect(shouldShowPushPrompt('granted', 'ready')).toBe(false);
    expect(shouldShowPushPrompt('denied', 'idle')).toBe(false);
  });
});

describe('NotificationBell portal and PWA icon/allowlist config', () => {
  it('renders only a single DropdownMenuContent portal inside NotificationBell', () => {
    const bellSource = readFileSync(
      new URL('./components/notification-bell.tsx', import.meta.url),
      'utf8',
    );
    const contentMatches = bellSource.match(/<DropdownMenuContent\b/g) ?? [];
    expect(contentMatches).toHaveLength(1);
    expect(bellSource).toContain('if (!publicKey)');
    expect(bellSource).toContain('Mark all read');
  });

  it('uses /favicon.svg instead of /vite.svg and allows auth/onboarding SPA navigation fallback', () => {
    const workerSource = readFileSync(
      new URL('../../../public/push-worker.js', import.meta.url),
      'utf8',
    );
    const viteConfigSource = readFileSync(
      new URL('../../../vite.config.ts', import.meta.url),
      'utf8',
    );
    expect(workerSource).not.toContain('/vite.svg');
    expect(workerSource).toContain('/favicon.svg');
    expect(viteConfigSource).not.toContain('/vite.svg');
    expect(viteConfigSource).toContain('/favicon.svg');
    expect(viteConfigSource).toContain('/^\\/$/');
    expect(viteConfigSource).toContain('/^\\/update-password/');
    expect(viteConfigSource).toContain('/^\\/signup/');
    expect(viteConfigSource).toContain('/^\\/onboarding/');
  });
});
