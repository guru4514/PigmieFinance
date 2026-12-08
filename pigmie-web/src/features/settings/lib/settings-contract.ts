export const GLOBAL_SIGN_OUT_SCOPE = 'global' as const;

export type GlobalSignOutClient = (options: {
  scope: typeof GLOBAL_SIGN_OUT_SCOPE;
}) => Promise<{
  error: { message?: string } | null;
}>;

/**
 * Builds the password reset redirect URL targeting the dedicated
 * /update-password recovery route rather than /login.
 */
export function buildPasswordResetRedirect(origin: string): string {
  const normalized = origin.trim().replace(/\/+$/, '');
  if (!normalized) {
    throw new Error('Application origin is required for password reset redirect');
  }
  return `${normalized}/update-password`;
}

/**
 * Revokes all active sessions via Supabase global sign-out and surfaces any
 * error rather than clearing local UI state silently.
 */
export async function executeGlobalSignOut(
  signOut: GlobalSignOutClient,
): Promise<void> {
  const { error } = await signOut({ scope: GLOBAL_SIGN_OUT_SCOPE });
  if (error) {
    throw new Error(error.message || 'Failed to sign out of all sessions');
  }
}
