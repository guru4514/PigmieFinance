import { describe, expect, it, vi } from 'vitest';
import {
  buildOrganizationUpdatePayload,
  buildPasswordResetRedirect,
  executeGlobalSignOut,
  GLOBAL_SIGN_OUT_SCOPE,
  organizationProfileSchema,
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

  it('validates optional empty strings for contactEmail and contactPhone in organizationProfileSchema', () => {
    const emptyContacts = organizationProfileSchema.safeParse({
      name: '  Acme Finance  ',
      contactEmail: '   ',
      contactPhone: '',
    });
    expect(emptyContacts.success).toBe(true);
    if (emptyContacts.success) {
      expect(emptyContacts.data).toEqual({
        name: 'Acme Finance',
        contactEmail: '',
        contactPhone: '',
      });
    }

    const validEmail = organizationProfileSchema.safeParse({
      name: 'Acme Finance',
      contactEmail: ' support@acme.in ',
      contactPhone: ' +919876543210 ',
    });
    expect(validEmail.success).toBe(true);

    const invalidEmail = organizationProfileSchema.safeParse({
      name: 'Acme Finance',
      contactEmail: 'not-an-email',
      contactPhone: '',
    });
    expect(invalidEmail.success).toBe(false);
  });

  it('strips empty contactEmail and contactPhone strings to undefined in PATCH payload', () => {
    const stripped = buildOrganizationUpdatePayload({
      name: '  Acme Finance  ',
      contactEmail: '   ',
      contactPhone: '',
    });
    expect(stripped).toEqual({
      name: 'Acme Finance',
      contactEmail: undefined,
      contactPhone: undefined,
    });
    expect(JSON.parse(JSON.stringify(stripped))).toEqual({
      name: 'Acme Finance',
    });

    const populated = buildOrganizationUpdatePayload({
      name: 'Acme Finance',
      contactEmail: ' support@acme.in ',
      contactPhone: ' +919876543210 ',
    });
    expect(populated).toEqual({
      name: 'Acme Finance',
      contactEmail: 'support@acme.in',
      contactPhone: '+919876543210',
    });
  });
});
