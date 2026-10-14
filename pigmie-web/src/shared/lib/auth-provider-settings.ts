/** Public provider capabilities only; never changes provider configuration. */
export async function googleSignInEnabled(): Promise<boolean> {
  try {
    const response = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/auth/v1/settings`, {
      headers: { apikey: import.meta.env.VITE_SUPABASE_ANON_KEY },
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return false;
    const value: unknown = await response.json();
    if (!value || typeof value !== 'object' || !('external' in value)) return false;
    const external = value.external;
    return !!external && typeof external === 'object' && 'google' in external && external.google === true;
  } catch { return false; }
}
