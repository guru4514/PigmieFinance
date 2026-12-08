import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  hasSecondFactor,
  listAuthenticators,
  enrollAuthenticator,
  verifyAuthenticator,
  getVerifiedTotpFactors,
  getUnverifiedTotpFactors,
} from './mfa';
import { supabase } from './supabase';

vi.mock('./supabase', () => ({
  supabase: {
    auth: {
      getSession: vi.fn(),
      mfa: {
        listFactors: vi.fn(),
        enroll: vi.fn(),
        unenroll: vi.fn(),
        challengeAndVerify: vi.fn(),
      },
    },
  },
}));

const token = (payload: unknown) => `synthetic.${btoa(JSON.stringify(payload))}.synthetic`;
const getSession = vi.mocked(supabase.auth.getSession);
const session = (id = 'account-a') => ({ data: { session: { user: { id } } }, error: null });

beforeEach(() => {
  vi.resetAllMocks();
  getSession.mockResolvedValue(session() as Awaited<ReturnType<typeof getSession>>);
});

describe('Authenticator session handling', () => {
  it('treats missing, malformed and unknown assurance as unverified', () => {
    for (const value of [undefined, '', 'invalid', token({ aal: 'aal1' }), token({ aal: 'unknown' }), token(null)]) {
      expect(hasSecondFactor(value)).toBe(false);
    }
    expect(hasSecondFactor(token({ aal: 'aal2' }))).toBe(true);
  });

  it('uses the current account for factor lookup and returns its verified authenticators', async () => {
    const verified = [{ id: 'factor', factor_type: 'totp' as const, status: 'verified' as const, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' }];
    const abandoned = [{ id: 'abandoned', factor_type: 'totp' as const, status: 'unverified' as const, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' }];
    vi.mocked(supabase.auth.mfa.listFactors).mockResolvedValue({
      data: { all: [...verified, ...abandoned], totp: verified, phone: [], webauthn: [] },
      error: null,
    } as Awaited<ReturnType<typeof supabase.auth.mfa.listFactors>>);
    expect(await listAuthenticators('account-a')).toEqual(verified);
    expect(getSession).toHaveBeenCalledTimes(2);
  });

  it('ignores abandoned unverified TOTP factors in data.all when listing authenticators', async () => {
    const abandoned = { id: 'stale-unverified', factor_type: 'totp' as const, status: 'unverified' as const, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' };
    vi.mocked(supabase.auth.mfa.listFactors).mockResolvedValue({
      data: { all: [abandoned], totp: [], phone: [], webauthn: [] },
      error: null,
    } as Awaited<ReturnType<typeof supabase.auth.mfa.listFactors>>);

    expect(await listAuthenticators('account-a')).toEqual([]);
    expect(getVerifiedTotpFactors({ all: [abandoned], totp: [abandoned] })).toEqual([]);
    expect(getUnverifiedTotpFactors({ all: [abandoned], totp: [] })).toEqual([abandoned]);
  });

  it('cleans up abandoned unverified TOTP factors from data.all before re-enrolling without removing verified ones', async () => {
    const verified = { id: 'verified-1', factor_type: 'totp' as const, status: 'verified' as const, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' };
    const staleA = { id: 'stale-a', factor_type: 'totp' as const, status: 'unverified' as const, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' };
    const staleB = { id: 'stale-b', factor_type: 'totp' as const, status: 'unverified' as const, created_at: '2026-01-02T00:00:00Z', updated_at: '2026-01-02T00:00:00Z' };
    const phoneUnverified = { id: 'phone-1', factor_type: 'phone' as const, status: 'unverified' as const, created_at: '2026-01-02T00:00:00Z', updated_at: '2026-01-02T00:00:00Z' };

    vi.mocked(supabase.auth.mfa.listFactors).mockResolvedValue({
      data: { all: [verified, staleA, staleB, phoneUnverified], totp: [verified], phone: [], webauthn: [] },
      error: null,
    } as Awaited<ReturnType<typeof supabase.auth.mfa.listFactors>>);
    vi.mocked(supabase.auth.mfa.unenroll).mockResolvedValue({ data: { id: 'stale-a' }, error: null } as Awaited<ReturnType<typeof supabase.auth.mfa.unenroll>>);
    vi.mocked(supabase.auth.mfa.enroll).mockResolvedValue({
      data: {
        type: 'totp',
        id: 'fresh-factor',
        friendly_name: 'Pigmie fresh',
        totp: { secret: 'SYNTHETIC', qr_code: 'data:image/svg+xml;utf-8,<svg/>', uri: 'otpauth://synthetic' },
      },
      error: null,
    });

    const enrolled = await enrollAuthenticator('account-a');
    expect(enrolled.id).toBe('fresh-factor');
    expect(supabase.auth.mfa.unenroll).toHaveBeenCalledTimes(2);
    expect(supabase.auth.mfa.unenroll).toHaveBeenNthCalledWith(1, { factorId: 'stale-a' });
    expect(supabase.auth.mfa.unenroll).toHaveBeenNthCalledWith(2, { factorId: 'stale-b' });
    expect(supabase.auth.mfa.enroll).toHaveBeenCalledTimes(1);
  });

  it('does not ask for factors after the account changed', async () => {
    getSession.mockResolvedValue(session('account-b') as Awaited<ReturnType<typeof getSession>>);
    await expect(listAuthenticators('account-a')).rejects.toThrow('account changed');
    expect(supabase.auth.mfa.listFactors).not.toHaveBeenCalled();
  });

  it('discards an enrollment response from an account that changed while it was loading', async () => {
    getSession.mockResolvedValueOnce(session() as Awaited<ReturnType<typeof getSession>>).mockResolvedValueOnce(session('account-b') as Awaited<ReturnType<typeof getSession>>);
    vi.mocked(supabase.auth.mfa.listFactors).mockResolvedValue({
      data: { all: [], totp: [], phone: [], webauthn: [] },
      error: null,
    } as Awaited<ReturnType<typeof supabase.auth.mfa.listFactors>>);
    vi.mocked(supabase.auth.mfa.enroll).mockResolvedValue({ data: { type: 'totp', id: 'factor', totp: { secret: 'SYNTHETIC', qr_code: 'data:image/svg+xml;utf-8,<svg/>', uri: 'otpauth://synthetic' } }, error: null });
    await expect(enrollAuthenticator('account-a')).rejects.toThrow('account changed');
  });

  it('does not verify a malformed code', async () => {
    await expect(verifyAuthenticator('account-a', 'factor', '12345x')).rejects.toThrow('six-digit');
    expect(supabase.auth.mfa.challengeAndVerify).not.toHaveBeenCalled();
  });

  it('requires the provider result to establish second-factor assurance', async () => {
    vi.mocked(supabase.auth.mfa.challengeAndVerify).mockResolvedValue({ data: { access_token: token({ aal: 'aal1' }) }, error: null } as Awaited<ReturnType<typeof supabase.auth.mfa.challengeAndVerify>>);
    await expect(verifyAuthenticator('account-a', 'factor', '123456')).rejects.toThrow('second-factor');
  });

  it('accepts a verified provider session for the same account', async () => {
    const data = { access_token: token({ aal: 'aal2' }) };
    vi.mocked(supabase.auth.mfa.challengeAndVerify).mockResolvedValue({ data, error: null } as Awaited<ReturnType<typeof supabase.auth.mfa.challengeAndVerify>>);
    expect(await verifyAuthenticator('account-a', 'factor', '123456')).toEqual(data);
    expect(supabase.auth.mfa.challengeAndVerify).toHaveBeenCalledWith({ factorId: 'factor', code: '123456' });
  });

  it('propagates provider failures rather than granting a verified state', async () => {
    vi.mocked(supabase.auth.mfa.listFactors).mockRejectedValue(new Error('synthetic provider failure'));
    await expect(listAuthenticators('account-a')).rejects.toThrow('provider failure');
    expect(hasSecondFactor(undefined)).toBe(false);
  });
});
