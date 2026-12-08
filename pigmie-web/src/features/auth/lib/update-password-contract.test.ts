import { describe, expect, it } from 'vitest';
import {
  resolvePasswordUpdateDestination,
  resolvePostPasswordUpdateNavigation,
  resolveUpdatePasswordError,
  validateNewPassword,
} from './update-password-contract';

describe('update-password contract helpers', () => {
  it('enforces at least 8 characters on new password validation', () => {
    expect(validateNewPassword('1234567')).toContain('8 characters');
    expect(validateNewPassword('ValidPass#2026')).toBeNull();
  });

  it('surfaces distinct actionable messages for same_password, weak_password, insufficient_aal, and expired links', () => {
    expect(
      resolveUpdatePasswordError({ code: 'same_password' }),
    ).toEqual({
      message: 'Choose a new password that differs from your previous password.',
      requiresMfa: false,
      expired: false,
    });

    expect(
      resolveUpdatePasswordError({
        code: 'weak_password',
        message: 'Password should contain at least one uppercase letter',
      }),
    ).toEqual({
      message:
        'Password does not meet security requirements. Use at least 8 characters mixing uppercase, lowercase, numbers, and symbols.',
      requiresMfa: false,
      expired: false,
    });

    expect(
      resolveUpdatePasswordError({
        code: 'insufficient_aal',
        message: 'AAL2 session is required to update user',
      }),
    ).toMatchObject({
      requiresMfa: true,
      expired: false,
    });

    expect(
      resolveUpdatePasswordError({ code: 'otp_expired' }),
    ).toMatchObject({
      requiresMfa: false,
      expired: true,
    });
  });

  it('routes staff to /app/dashboard, customers to /portal/dashboard, and fallback to /login', () => {
    expect(resolvePasswordUpdateDestination('staff')).toBe('/app/dashboard');
    expect(resolvePasswordUpdateDestination('customer')).toBe('/portal/dashboard');
    expect(resolvePasswordUpdateDestination(undefined)).toBe('/login');
  });

  it('waits for /auth/me resolution before falling back to /login', () => {
    expect(
      resolvePostPasswordUpdateNavigation({
        passwordUpdated: true,
        authLoading: true,
        userType: undefined,
      }),
    ).toBeNull();

    expect(
      resolvePostPasswordUpdateNavigation({
        passwordUpdated: true,
        authLoading: false,
        userType: 'staff',
      }),
    ).toBe('/app/dashboard');

    expect(
      resolvePostPasswordUpdateNavigation({
        passwordUpdated: true,
        authLoading: false,
        userType: undefined,
      }),
    ).toBe('/login');
  });
});
