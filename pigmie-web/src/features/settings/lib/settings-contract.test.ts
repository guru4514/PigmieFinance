import { describe, expect, it, vi } from 'vitest';
import {
  buildPasswordResetRedirect,
  executeGlobalSignOut,
  GLOBAL_SIGN_OUT_SCOPE,
} from './settings-contract';

describe('settings contracts', () => {
  it('builds the password reset redirect URL targeting /update-password', () => {
    expect(buildPasswordResetRedirect('https://app.pigmie.in')).toBe(
      'https://app.pigmie.in/update-password',
    );
    expect(buildPasswordResetRedirect('http://localhost:5173/')).toBe(
      'http://localhost:5173/update-password',
    );
  });

  it('rejects empty or invalid origin strings for password reset redirect', () => {
    expect(() => buildPasswordResetRedirect('')).toThrow();
    expect(() => buildPasswordResetRedirect('   ')).toThrow();
  });

  it('calls signOut with global scope and throws when Supabase returns an error', async () => {
    const signOutOk = vi.fn().mockResolvedValue({ error: null });
    await expect(executeGlobalSignOut(signOutOk)).resolves.toBeUndefined();
    expect(signOutOk).toHaveBeenCalledWith({ scope: GLOBAL_SIGN_OUT_SCOPE });
    expect(signOutOk).toHaveBeenCalledWith({ scope: 'global' });

    const signOutErr = vi
      .fn()
      .mockResolvedValue({ error: { message: 'Session revocation failed' } });
    await expect(executeGlobalSignOut(signOutErr)).rejects.toThrow(
      'Session revocation failed',
    );
  });
});
