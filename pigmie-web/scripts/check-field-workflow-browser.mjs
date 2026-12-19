import assert from "node:assert/strict";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { syntheticBrowser } from "./synthetic-browser.mjs";
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
let browser,
  phase = "startup",
  branchActive = true,
  failDue = false,
  malformedDue = false,
  failBranches = false,
  staffPosts = 0;
let member = {
  id: id(4),
  fullName: "Synthetic agent",
  email: "synthetic-agent@example.test",
  role: "agent",
  isActive: true,
  branchId: null,
  createdAt: "2026-10-14T06:00:00Z",
};
const staffPatches = [];
let setupMode = 'disabled', setupRequests = 0;
const setupStatus = () => ({ emailConfirmed: false, kind: 'invitation', status: setupMode === 'unknown' ? 'unknown' : setupMode === 'requested' ? 'requested' : 'not_sent', requestedAt: ['unknown', 'requested'].includes(setupMode) ? '2026-10-14T06:00:00.000Z' : null, retryAt: setupMode === 'requested' ? '2026-10-14T06:15:00.000Z' : null, deliveryEnabled: setupMode !== 'disabled', canRequest: setupMode === 'enabled' });
try {
  browser = await syntheticBrowser(
    resolve(dirname(fileURLToPath(import.meta.url)), ".."),
    "field-workflow",
    4189,
    async (url, request) => {
      if (url.pathname.endsWith("/auth/me"))
        return {
          body: {
            userType: "staff",
            id: id(1),
            organizationId: id(2),
            fullName: "Synthetic admin",
            branchId: id(3),
            role: "org_admin",
            twoFactorEnabled: true,
          },
        };
      if (url.pathname.endsWith("/branches") && request.method === "GET")
        return failBranches
          ? { status: 503, body: {} }
          : {
              body:
                branchActive ||
                url.searchParams.get("includeInactive") === "true"
                  ? [
                      {
                        id: id(3),
                        name: "Synthetic branch",
                        address: null,
                        isActive: branchActive,
                      },
                    ]
                  : [],
            };
      if (
        url.pathname.endsWith(`/branches/${id(3)}`) &&
        request.method === "PATCH"
      ) {
        branchActive = JSON.parse(request.postData).isActive;
        return { body: { id: id(3) } };
      }
      if (url.pathname.endsWith("/staff") && request.method === "POST") {
        staffPosts++;
        assert.equal(JSON.parse(request.postData).branchId, id(3));
        return staffPosts === 1
          ? {
              body: {
                id: id(4),
                invitation: {
                  status: "not_sent",
                  reason: "staging_delivery_suppressed",
                },
              },
            }
          : {
              status: 409,
              body: {
                error: { message: "This email already has an account." },
              },
            };
      }
      if (
        url.pathname.endsWith(`/staff/${id(4)}`) &&
        request.method === "PATCH"
      ) {
        const data = JSON.parse(request.postData);
        staffPatches.push(data);
        member = { ...member, ...data };
        return { body: member };
      }
      if (url.pathname.endsWith('/account-setup')) {
        if (request.method === 'POST') { setupRequests++; setupMode = 'requested'; }
        return { body: setupStatus() };
      }
      if (url.pathname.endsWith("/staff")) return { body: { data: [member] } };
      if (url.pathname.endsWith("/collections/due-today"))
        return failDue
          ? { status: 503, body: {} }
          : { body: malformedDue ? "<html>fallback</html>" : [] };
      return { body: [] };
    },
  );
  const select = async (index, label) => {
    await browser.until(() =>
      browser.evaluate(
        `!!document.querySelectorAll('[role=combobox]')[${index}] && !document.querySelectorAll('[role=combobox]')[${index}].disabled`,
      ),
    );
    await browser.evaluate(
      `document.querySelectorAll('[role=combobox]')[${index}].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))`,
    );
    await browser.until(() =>
      browser.evaluate(
        `!![...document.querySelectorAll('[role=option]')].find(item => item.textContent === ${JSON.stringify(label)})`,
      ),
    );
    await browser.evaluate(
      `[...document.querySelectorAll('[role=option]')].find(item => item.textContent === ${JSON.stringify(label)}).click()`,
    );
  };
  await browser.session(id(9));
  await browser.navigate("/app/staff/new");
  phase = "staff branch selector";
  await browser.until(() => browser.visible("Add Staff Member"));
  await select(1, "Synthetic branch");
  assert(!(await browser.visible("nav.cancel")));
  assert(await browser.visible("Collection History"));
  await browser.field("#fullName", "Synthetic agent");
  await browser.field("#email", "synthetic-agent@example.test");
  await select(0, "Agent");
  await browser.click("Add Staff Member");
  await browser.until(() => browser.visible("No invitation was sent"));
  phase = "duplicate staff";
  await browser.navigate("/app/staff/new");
  await browser.until(() =>
    browser.evaluate('!!document.querySelector("#fullName")'),
  );
  await browser.field("#fullName", "Synthetic agent");
  await browser.field("#email", "synthetic-agent@example.test");
  await select(0, "Agent");
  await select(1, "Synthetic branch");
  await browser.click("Add Staff Member");
  await browser.until(() =>
    browser.visible("This email already has an account."),
  );
  assert.equal(staffPosts, 2);
  phase = "existing staff profile and deactivation";
  await browser.navigate("/app/staff");
  await browser.until(() => browser.visible("Synthetic agent"));
  assert(!(await browser.visible("Invalid Date")));
  const menu = async (label) => {
    await browser.evaluate(
      "document.querySelector('[aria-label=\"Manage Synthetic agent\"]').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))",
    );
    await browser.until(() =>
      browser.evaluate(
        `!![...document.querySelectorAll('[role=menuitem]')].find(item => item.textContent.trim() === ${JSON.stringify(label)})`,
      ),
    );
    await browser.evaluate(
      `[...document.querySelectorAll('[role=menuitem]')].find(item => item.textContent.trim() === ${JSON.stringify(label)}).click()`,
    );
  };
  phase = 'account setup suppression';
  await menu('Account Setup');
  await browser.until(() => browser.visible('Email delivery is disabled'));
  assert(await browser.evaluate("[...document.querySelectorAll('button')].find(b => b.textContent === 'Request invitation email').disabled"));
  assert.equal(setupRequests, 0);
  setupMode = 'enabled';
  await browser.click('Refresh status');
  await browser.until(() => browser.evaluate("[...document.querySelectorAll('button')].find(b => b.textContent === 'Request invitation email')?.disabled === false"));
  await browser.click('Request invitation email');
  await browser.until(() => browser.visible('Inbox delivery and link acceptance are not confirmed'));
  assert.equal(setupRequests, 1);
  assert(await browser.evaluate("[...document.querySelectorAll('button')].find(b => b.textContent === 'Request invitation email').disabled"));
  setupMode = 'unknown';
  await browser.click('Refresh status');
  await browser.until(() => browser.visible('Delivery outcome unknown'));
  assert(await browser.evaluate("[...document.querySelectorAll('button')].find(b => b.textContent === 'Request invitation email').disabled"));
  await browser.call('Page.reload');
  await browser.until(() => browser.visible('Synthetic agent'));
  await menu("Edit Profile");
  phase = "profile email and branch";
  await browser.until(() => browser.visible("Sign-in email changes require"));
  assert(
    await browser.evaluate(
      "document.querySelector('[role=dialog] input[type=email]').readOnly",
    ),
  );
  await select(0, "Synthetic branch");
  phase = "profile save";
  await browser.click("Save Changes");
  await browser.until(() =>
    browser.evaluate("!document.querySelector('[role=dialog]')"),
  );
  phase = "profile payload";
  assert.deepEqual(Object.keys(staffPatches[0]).sort(), [
    "branchId",
    "fullName",
  ]);
  assert.equal(staffPatches[0].branchId, id(3));
  phase = "staff deactivation menu";
  await browser.evaluate("void (window.confirm = () => true)");
  await menu("Deactivate");
  phase = "staff deactivation response";
  await browser.until(() =>
    browser.evaluate(
      "[...document.querySelectorAll('tbody tr')].some(row => row.querySelectorAll('td')[2]?.textContent?.trim().toLowerCase() === 'inactive')",
    ),
  );
  assert.deepEqual(staffPatches[1], { isActive: false });
  phase = "branch deactivate/reactivate";
  await browser.navigate("/app/branches");
  await browser.until(() => browser.visible("Synthetic branch"));
  await browser.evaluate(
    "document.querySelector('[aria-label=\"Deactivate Synthetic branch\"]').click()",
  );
  await browser.until(() =>
    browser.evaluate(
      '!!document.querySelector("[aria-label=" + JSON.stringify("Activate Synthetic branch") + "]")',
    ),
  );
  await browser.evaluate(
    "document.querySelector('[aria-label=\"Activate Synthetic branch\"]').click()",
  );
  await browser.until(() =>
    browser.evaluate(
      '!!document.querySelector("[aria-label=" + JSON.stringify("Deactivate Synthetic branch") + "]")',
    ),
  );
  phase = "due empty versus failed";
  await browser.navigate("/app/collections/today");
  await browser.until(() => browser.visible("first installment later"));
  failDue = true;
  await browser.call("Page.reload");
  await browser.until(() => browser.visible("Collections could not be loaded"));
  assert(!(await browser.visible("No collections today")));
  failDue = false;
  malformedDue = true;
  await browser.call("Page.reload");
  await browser.until(() => browser.visible("Collections could not be loaded"));
  phase = "branch failed versus absent";
  failBranches = true;
  await browser.navigate("/app/staff/new");
  await browser.until(() =>
    browser.visible("Could not load branches").catch(() => false),
  );
  await browser.until(() =>
    browser.evaluate(
      "!!document.querySelector('form button[type=submit]')?.disabled",
    ),
  );
  phase = 'expired account link';
  await browser.evaluate("localStorage.removeItem('sb-example-auth-token')");
  await browser.navigate('/update-password');
  await browser.until(() => browser.visible('This account link is unavailable or has expired'));
  assert(await browser.evaluate("document.querySelector('form button[type=submit]').disabled"));
  console.log(
    "PASS: account setup suppression/request/cooldown/unknown and expired-link recovery; branch array options, translated navigation, truthful suppressed invitation, safe duplicate conflict, deactivate/reactivate, empty due explanation, request/HTML failures and blocked recording on branch-read failure.",
  );
} catch {
  console.error(
    `Field workflow browser verification failed during ${phase}; synthetic account/provider details suppressed.`,
  );
  process.exitCode = 1;
  console.error(
    JSON.stringify({
      staffPatchFields: staffPatches.map(Object.keys),
      fixtureActive: member.isActive,
    }),
  );
  if (browser)
    console.error(
      JSON.stringify(
        await browser
          .evaluate(
            `({
    form: !!document.querySelector('form'), submit: !!document.querySelector('form button[type=submit]'),
    submitDisabled: document.querySelector('form button[type=submit]')?.disabled,
    branchError: document.body.innerText.includes('Could not load branches'),
    collectionError: document.body.innerText.includes('Collections could not be loaded'),
    dialog: !!document.querySelector('[role=dialog]'), menuCount: document.querySelectorAll('[role=menuitem]').length,
    fixtureStatuses: [...document.querySelectorAll('tbody tr')].map(row => row.querySelectorAll('td')[2]?.textContent?.trim()),
    routeStaff: location.pathname === '/app/staff/new'
  })`,
          )
          .catch(() => ({ diagnosticsUnavailable: true })),
      ),
    );
} finally {
  await browser?.stop();
}
