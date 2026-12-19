import { describe, expect, it, vi } from 'vitest';
import { extractApiErrorMessage, signOutWithPushCleanup } from './utils';

describe('shared utils error extraction and logout push cleanup', () => {
  it('extracts nested API error messages and string arrays with fallback', () => {
    expect(
      extractApiErrorMessage(
        { response: { data: { error: { message: 'Approval denied' } } } },
        'Fallback',
      ),
    ).toBe('Approval denied');
    expect(
      extractApiErrorMessage(
        { response: { data: { message: ['Field A invalid', 'Field B required'] } } },
        'Fallback',
      ),
    ).toBe('Field A invalid, Field B required');
    expect(extractApiErrorMessage(new Error('Network down'), 'Fallback')).toBe(
      'Network down',
    );
    expect(extractApiErrorMessage({}, 'Fallback')).toBe('Fallback');
  });

  it('unregisters push subscription before signing out and never blocks logout on failures', async () => {
    const order: string[] = [];
    const unsubscribeBrowser = vi.fn(async () => {
      order.push('browser');
      return true;
    });
    const subscription = {
      endpoint: 'https://push.example/sub',
      toJSON: () => ({ endpoint: 'https://push.example/sub' }),
      unsubscribe: unsubscribeBrowser,
    };
    const unsubscribeServer = vi.fn(async () => {
      order.push('server');
    });
    const signOut = vi.fn(async () => {
      order.push('signOut');
    });

    await signOutWithPushCleanup({
      getRegistration: async () => ({
        pushManager: { getSubscription: async () => subscription },
      }),
      unsubscribeServer,
      signOut,
    });

    expect(order).toEqual(['server', 'browser', 'signOut']);

    const failingSignOut = vi.fn(async () => undefined);
    await signOutWithPushCleanup({
      getRegistration: async () => {
        throw new Error('SW unavailable');
      },
      unsubscribeServer,
      signOut: failingSignOut,
    });
    expect(failingSignOut).toHaveBeenCalledOnce();
  });
});
