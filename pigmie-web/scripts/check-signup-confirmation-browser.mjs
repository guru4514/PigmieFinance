import assert from 'node:assert/strict';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { syntheticBrowser } from './synthetic-browser.mjs';
let browser, organizationRequests = 0;
let phase = 'startup';
const id = '00000000-0000-4000-8000-000000000111';
try {
  browser = await syntheticBrowser(resolve(dirname(fileURLToPath(import.meta.url)), '..'), 'signup-confirmation', 4188, async url => {
    if (url.pathname.endsWith('/auth/me')) return { body: { userType: 'unprovisioned' } };
    if (url.pathname.endsWith('/organizations')) {
      organizationRequests++;
      return organizationRequests === 1 ? { status: 401, body: { message: 'Synthetic expired session' } } : { body: { id } };
    }
    return { status: 503, body: {} };
  });
  await browser.call('Page.enable');
  await browser.call('Page.addScriptToEvaluateOnNewDocument', { source: `
    const originalFetch = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      if (!url.startsWith('https://example.supabase.co/auth/v1/')) return originalFetch(input, init);
      let body;
      if (url.includes('/settings')) body = { external: { email: true, google: false } };
      else if (url.includes('/signup')) body = { id: '${id}', email: 'synthetic@example.test', aud: 'authenticated', identities: [], confirmation_sent_at: new Date().toISOString() };
      else if (url.includes('/token')) body = {
        access_token: 'e30.' + btoa(JSON.stringify({ sub: '${id}', exp: 4070908800, aal: 'aal1' })) + '.synthetic',
        refresh_token: 'synthetic-refresh', expires_in: 3600, expires_at: 4070908800, token_type: 'bearer',
        user: { id: '${id}', email: 'synthetic@example.test', aud: 'authenticated', identities: [], email_confirmed_at: new Date().toISOString() }
      };
      else body = {};
      return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
    };` });
  await browser.navigate('/signup');
  phase = 'signup form';
  await browser.until(() => browser.evaluate('!!document.querySelector("#email")'));
  assert(!(await browser.visible('Sign in with Google')));
  await browser.field('#fullName', 'Synthetic admin');
  await browser.field('#email', 'synthetic@example.test');
  await browser.field('#password', 'Synthetic-only-not-real-password');
  await browser.click('Continue');
  phase = 'confirmation required';
  await browser.until(() => browser.visible('Check your inbox'));
  assert.equal(organizationRequests, 0);
  assert(!(await browser.visible('Complete Setup')));
  await browser.click('I confirmed my email — continue setup');
  phase = 'confirmed sign-in';
  await browser.until(() => browser.visible('Complete Setup'));
  await browser.field('#orgName', 'Synthetic confirmation flow');
  await browser.click('Complete Setup');
  phase = 'expired-session recovery';
  await browser.until(() => browser.visible('Your sign-in expired'));
  assert.equal(await browser.evaluate("document.querySelector('#fullName').value"), 'Synthetic admin');
  await browser.click('I confirmed my email — continue setup');
  await browser.until(() => browser.visible('Complete Setup'));
  assert.equal(await browser.evaluate("document.querySelector('#orgName').value"), 'Synthetic confirmation flow');
  await browser.click('Complete Setup');
  phase = 'organization submission';
  await browser.until(() => browser.visible('Provisioning Complete'));
  assert.equal(organizationRequests, 2);
  console.log('PASS: disabled Google hidden; missing signup session waits for confirmation; signed-in setup and expired-session recovery preserve form and make one successful synthetic provision.');
} catch {
  console.error(`Signup confirmation browser verification failed during ${phase}; provider/account details suppressed.`); process.exitCode = 1;
  if (browser) console.error(JSON.stringify(await browser.evaluate(`({
    confirmationVisible: document.body.innerText.includes('Check your inbox'),
    organizationVisible: document.body.innerText.includes('Complete Setup'),
    hasEmail: !!document.querySelector('#email')?.value,
    hasPassword: !!document.querySelector('#password')?.value,
    missingCredentials: document.body.innerText.includes('You must provide'),
    failedFetch: document.body.innerText.includes('fetch'),
    providerDenied: document.body.innerText.includes('Synthetic provider denied'),
    errorPresent: !!document.querySelector('.text-red-500'),
    loading: document.body.innerText.includes('Please wait')
  })`).catch(() => ({ diagnosticsUnavailable: true }))));
} finally { await browser?.stop(); }
