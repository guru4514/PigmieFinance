export interface PasswordUpdateErrorResolution {
  message: string;
  requiresMfa: boolean;
  expired: boolean;
}

export const MIN_PASSWORD_LENGTH = 8;

/** Validate client-side minimum password requirements before calling auth services. */
export function validateNewPassword(password: string): string | null {
  if (!password || password.length < MIN_PASSWORD_LENGTH) {
    return `Password must be at least ${MIN_PASSWORD_LENGTH} characters and include a mix of uppercase, lowercase, numbers, or symbols.`;
  }
  return null;
}

/** Map auth provider errors on password update to safe, actionable user messages. */
export function resolveUpdatePasswordError(
  error: unknown,
): PasswordUpdateErrorResolution {
  const errObj =
    typeof error === 'object' && error !== null
      ? (error as { code?: unknown; message?: unknown })
      : {};
  const code = typeof errObj.code === 'string' ? errObj.code.toLowerCase() : '';
  const rawMessage =
    typeof errObj.message === 'string' ? errObj.message.toLowerCase() : '';

  if (
    code === 'insufficient_aal' ||
    rawMessage.includes('aal2') ||
    rawMessage.includes('mfa')
  ) {
    return {
      message:
        'Authenticator verification is required to change your password. Enter your 6-digit code below and retry.',
      requiresMfa: true,
      expired: false,
    };
  }

  if (
    code === 'same_password' ||
    rawMessage.includes('different from the old password') ||
    rawMessage.includes('same password')
  ) {
    return {
      message: 'Choose a new password that differs from your previous password.',
      requiresMfa: false,
      expired: false,
    };
  }

  if (
    code === 'weak_password' ||
    rawMessage.includes('password should be') ||
    rawMessage.includes('weak') ||
    rawMessage.includes('at least') ||
    rawMessage.includes('character')
  ) {
    return {
      message:
        'Password does not meet security requirements. Use at least 8 characters mixing uppercase, lowercase, numbers, and symbols.',
      requiresMfa: false,
      expired: false,
    };
  }

  if (
    code === 'session_not_found' ||
    code === 'otp_expired' ||
    rawMessage.includes('expired') ||
    rawMessage.includes('session missing')
  ) {
    return {
      message:
        'This account link or session has expired. Request a new email from your administrator or use password recovery on the sign-in page.',
      requiresMfa: false,
      expired: true,
    };
  }

  return {
    message:
      'The password could not be updated. Verify password requirements (8+ characters with mixed character types) or request a new recovery email.',
    requiresMfa: false,
    expired: false,
  };
}

/** Resolve post-password-update route based on the signed-in user type. */
export function resolvePasswordUpdateDestination(
  userType?: 'staff' | 'customer' | 'unprovisioned',
): string {
  if (userType === 'customer') return '/portal/dashboard';
  if (userType === 'staff') return '/app/dashboard';
  return '/login';
}

/**
 * Returns the destination route once `/auth/me` has resolved, or `null` while
 * auth/profile resolution is still in flight so we never prematurely redirect to `/login`.
 */
export function resolvePostPasswordUpdateNavigation(input: {
  passwordUpdated: boolean;
  authLoading: boolean;
  userType?: 'staff' | 'customer' | 'unprovisioned';
}): string | null {
  if (!input.passwordUpdated || input.authLoading) {
    return null;
  }
  return resolvePasswordUpdateDestination(input.userType);
}
