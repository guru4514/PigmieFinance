import { afterEach, describe, expect, it, vi } from 'vitest';
import { googleSignInEnabled } from './auth-provider-settings';
afterEach(() => vi.unstubAllGlobals());
describe('public Google capability', () => {
  it.each([true, false])('requires the provider to explicitly report %s', async enabled => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ external: { google: enabled } }) }));
    expect(await googleSignInEnabled()).toBe(enabled);
  });
  it.each([{ external: { google: 'true' } }, '<html>', {}, null])('does not enable OAuth from malformed settings', async value => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => value }));
    expect(await googleSignInEnabled()).toBe(false);
  });
  it('keeps unsupported OAuth hidden on network failure', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Synthetic offline')));
    expect(await googleSignInEnabled()).toBe(false);
  });
});
