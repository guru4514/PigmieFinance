// Isolated desktop UI verification. Every API/provider response is synthetic.
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import {
  existsSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
  rmSync,
  realpathSync,
} from "node:fs";
import { resolve, dirname, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const recovery = resolve(root, "../.recovery");
mkdirSync(recovery, { recursive: true });
const profile = resolve(recovery, `cash-browser-${randomUUID()}`);
mkdirSync(profile);
const chrome = [
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
].find(existsSync);
assert.ok(chrome, "Desktop Chromium is required");
const origin = "http://127.0.0.1:4185";
const staffId = "00000000-0000-4000-8000-000000000001";
const organizationId = "00000000-0000-4000-8000-000000000002";
const otherId = "00000000-0000-4000-8000-000000000003";
const account = "00000000-0000-4000-8000-000000000004";
let role = "org_admin";
let failSummary = false;
let failDeposits = false;
let emptySummary = false;
let recorded;
const reportRequests = [];
const deposits = [
  {
    id: "self-handover",
    agentId: staffId,
    agent: { fullName: "Synthetic reviewer" },
    amount: 1,
    status: "pending",
    depositDate: "2026-10-14",
  },
  {
    id: "other-handover",
    agentId: otherId,
    agent: { fullName: "Synthetic collector" },
    amount: 15,
    status: "pending",
    depositDate: "2026-10-14",
  },
];
const summary = [
  {
    agentId: otherId,
    agentName: "Synthetic collector",
    isActive: false,
    openingBalance: 30.1,
    totalCollected: 40.25,
    totalDeposited: 25,
    closingBalance: 45.35,
    pendingHandoverBalance: 15.5,
    disputedHandoverBalance: 8.75,
    totalReversed: 5.25,
    reversalsRecordedInPeriod: 20,
  },
];
let server, browser, socket;
let nextId = 0;
let phase = "synthetic browser startup";
const requests = new Map();
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
async function until(predicate) {
  const deadline = Date.now() + 30000;
  while (Date.now() < deadline) {
    if (await predicate()) return;
    await wait(100);
  }
  throw new Error("Synthetic browser check timed out");
}
function call(method, params = {}) {
  const id = ++nextId;
  return new Promise((done, reject) => {
    const timer = setTimeout(() => {
      requests.delete(id);
      reject(new Error("Browser command timeout"));
    }, 15000);
    requests.set(id, {
      done: (value) => {
        clearTimeout(timer);
        done(value);
      },
      reject: () => {
        clearTimeout(timer);
        reject(new Error("Browser command failed"));
      },
    });
    socket.send(JSON.stringify({ id, method, params }));
  });
}
async function evaluate(expression) {
  const result = await call("Runtime.evaluate", {
    expression,
    awaitPromise: true,
    returnByValue: true,
  });
  assert.ok(!result.exceptionDetails, "Synthetic browser evaluation failed");
  return result.result.value;
}
async function respond(event) {
  const request = event.params.request;
  const url = new URL(request.url);
  let payload = [];
  let status = 200;
  if (url.hostname !== "127.0.0.1") {
    status = 503;
    payload = { message: "Synthetic provider denied" };
  } else if (url.pathname.endsWith("/auth/me"))
    payload = {
      userType: "staff",
      id: staffId,
      organizationId,
      fullName: "Synthetic reviewer",
      branchId: null,
      role,
      twoFactorEnabled: true,
    };
  else if (url.pathname.endsWith("/cash-deposits/reconciliation")) {
    reportRequests.push(url.search);
    if (failSummary) {
      status = 503;
      payload = { message: "Synthetic report failure" };
    } else payload = emptySummary ? [] : summary;
  } else if (
    url.pathname.endsWith("/cash-deposits") &&
    request.method === "POST"
  ) {
    recorded = JSON.parse(request.postData);
    payload = { id: "new-synthetic-handover" };
  } else if (url.pathname.endsWith("/cash-deposits")) {
    if (failDeposits) {
      status = 503;
      payload = { message: "Synthetic handover-list failure" };
    } else payload = deposits;
  } else if (url.pathname.endsWith("/count")) payload = { count: 0 };
  await call("Fetch.fulfillRequest", {
    requestId: event.params.requestId,
    responseCode: status,
    responseHeaders: [{ name: "Content-Type", value: "application/json" }],
    body: Buffer.from(JSON.stringify(payload)).toString("base64"),
  });
}
const visible = (phrase) =>
  evaluate(`document.body.innerText.includes(${JSON.stringify(phrase)})`);
const buttons = (label) =>
  evaluate(
    `[...document.querySelectorAll('button')].filter(button => button.textContent.trim() === ${JSON.stringify(label)}).length`,
  );
async function setDate(index, value) {
  await evaluate(
    `(() => { const input = document.querySelectorAll('input[type="date"]')[${index}]; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, ${JSON.stringify(value)}); input.dispatchEvent(new Event('input', { bubbles: true })); input.dispatchEvent(new Event('change', { bubbles: true })); })()`,
  );
}
try {
  const environment = {};
  for (const key of ["PATH", "Path", "SystemRoot", "TEMP", "TMP"])
    if (process.env[key]) environment[key] = process.env[key];
  Object.assign(environment, {
    APP_ENV: "staging",
    VITE_SUPABASE_URL: "https://example.supabase.co",
    VITE_SUPABASE_ANON_KEY: "sb_publishable_dummy_browser_test",
    VITE_API_URL: "/api/v1",
  });
  execFileSync(
    process.execPath,
    [resolve(root, "node_modules/vite/bin/vite.js"), "build"],
    { cwd: root, env: environment, stdio: "pipe", windowsHide: true },
  );
  server = spawn(
    process.execPath,
    [
      resolve(root, "node_modules/vite/bin/vite.js"),
      "preview",
      "--host",
      "127.0.0.1",
      "--port",
      "4185",
      "--strictPort",
    ],
    { cwd: root, env: environment, stdio: "ignore", windowsHide: true },
  );
  await until(async () => {
    try {
      return (await fetch(origin)).ok;
    } catch {
      return false;
    }
  });
  browser = spawn(
    chrome,
    [
      "--headless=new",
      "--disable-gpu",
      "--no-first-run",
      "--disable-background-networking",
      "--remote-debugging-port=0",
      `--user-data-dir=${profile}`,
      "about:blank",
    ],
    { stdio: "ignore", windowsHide: true },
  );
  const activePort = resolve(profile, "DevToolsActivePort");
  await until(() => existsSync(activePort));
  const port = readFileSync(activePort, "utf8").split("\n")[0];
  const targets = await (
    await fetch(`http://127.0.0.1:${port}/json/list`)
  ).json();
  socket = new WebSocket(
    targets.find((target) => target.type === "page").webSocketDebuggerUrl,
  );
  await new Promise((done, reject) => {
    socket.addEventListener("open", done, { once: true });
    socket.addEventListener("error", reject, { once: true });
  });
  socket.addEventListener("message", ({ data }) => {
    const event = JSON.parse(String(data));
    if (event.id) {
      const request = requests.get(event.id);
      requests.delete(event.id);
      if (event.error) request?.reject();
      else request?.done(event.result);
    }
    if (event.method === "Fetch.requestPaused")
      void respond(event).catch(() => {
        process.exitCode = 1;
      });
  });
  await call("Network.enable");
  // API mocking stays on this page target; service-worker behavior is exercised
  // independently by the existing real browser-recovery harness.
  await call("Network.setBypassServiceWorker", { bypass: true });
  await call("Fetch.enable", {
    patterns: [
      { urlPattern: "*api/v1/*" },
      { urlPattern: "*example.supabase.co*" },
    ],
  });
  await call("Emulation.setDeviceMetricsOverride", {
    width: 1440,
    height: 1000,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await call("Page.navigate", { url: `${origin}/login` });
  await until(() =>
    evaluate('!!document.querySelector("input[type=password]")'),
  );
  await evaluate(`(() => {
    const encode = value => btoa(JSON.stringify(value)).replace(/=/g, '').replace(/\\+/g, '-').replace(/\\//g, '_');
    const token = encode({ alg: 'HS256', typ: 'JWT' }) + '.' + encode({ sub: ${JSON.stringify(account)}, exp: 4070908800, aal: 'aal2', role: 'authenticated' }) + '.synthetic_signature';
    localStorage.setItem('sb-example-auth-token', JSON.stringify({ access_token: token, refresh_token: 'synthetic_refresh', expires_at: 4070908800, expires_in: 3600, token_type: 'bearer', user: { id: ${JSON.stringify(account)}, aud: 'authenticated', role: 'authenticated', email: 'synthetic@example.invalid', app_metadata: {}, user_metadata: {}, created_at: '2026-10-14T00:00:00Z' } }));
  })()`);
  await call("Page.navigate", { url: `${origin}/app/cash-deposits` });
  phase = "admin balances and independent review";
  await until(() => visible("Recorded cash balances"));
  for (const label of [
    "Inactive",
    "₹45.35",
    "₹15.50",
    "₹8.75",
    "Excludes ₹5.25",
    "Reversal activity",
  ])
    assert.ok(await visible(label));
  assert.equal(await buttons("Verify"), 1);
  assert.equal(await buttons("Record Handover"), 1);
  const screenshot = await call("Page.captureScreenshot", {
    format: "png",
    captureBeyondViewport: true,
  });
  writeFileSync(
    resolve(recovery, "cash-reconciliation-browser-check.png"),
    Buffer.from(screenshot.data, "base64"),
  );
  phase = "fractional handover recording";
  await evaluate(
    "[...document.querySelectorAll('button')].find(button => button.textContent.trim() === 'Record Handover').click()",
  );
  await until(() =>
    evaluate('!!document.querySelector("[role=dialog] input[type=number]")'),
  );
  await evaluate(
    `(() => { const input = document.querySelector('[role=dialog] input[type=number]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, '0.01'); input.dispatchEvent(new Event('input', { bubbles: true })); })()`,
  );
  await evaluate(
    "document.querySelector('[role=dialog] form').requestSubmit()",
  );
  await until(() => !!recorded);
  assert.equal(recorded.amount, 0.01);
  assert.match(recorded.depositDate, /^\d{4}-\d{2}-\d{2}$/);
  await until(() => evaluate('!document.querySelector("[role=dialog]")'));
  phase = "date filters and invalid range";
  await setDate(0, "2026-01-01");
  await setDate(1, "2026-01-31");
  await until(() =>
    reportRequests.includes("?startDate=2026-01-01&endDate=2026-01-31"),
  );
  await setDate(0, "2026-02-01");
  await until(() => visible("Choose valid dates"));
  assert.ok(!(await visible("Recorded cash balances")));
  phase = "handover-list failure visibility";
  failDeposits = true;
  await call("Page.reload");
  await until(() => visible("Handovers could not be loaded"));
  assert.ok(!(await visible("No deposits found")));
  failDeposits = false;
  phase = "report failure visibility";
  failSummary = true;
  await call("Page.reload");
  await until(() => visible("Cash balances could not be loaded"));
  assert.ok(!(await visible("Recorded cash balances")));
  failSummary = false;
  phase = "accountant and agent role controls";
  role = "accountant";
  await call("Page.reload");
  await until(() => visible("Recorded cash balances"));
  assert.equal(await buttons("Verify"), 0);
  assert.equal(await buttons("Record Handover"), 0);
  role = "agent";
  await call("Page.reload");
  await until(() => buttons("Record Handover"));
  assert.equal(await buttons("Verify"), 0);
  assert.ok(!(await visible("Recorded cash balances")));
  phase = "empty authorized report";
  role = "org_admin";
  emptySummary = true;
  await call("Page.reload");
  await until(() => visible("No staff cash records in scope"));
  const version = await call("Browser.getVersion");
  console.log(
    `Cash reconciliation UI passed in ${version.product}: totals, inactive staff, self-review hiding, fractional recording, dates/errors and role controls. Synthetic API only.`,
  );
} catch {
  console.error(
    `Cash browser verification failed at ${phase}; raw page/provider diagnostics suppressed.`,
  );
  process.exitCode = 1;
} finally {
  if (browser && browser.exitCode === null) {
    const stopped = new Promise((done) => browser.once("exit", done));
    try {
      await call("Browser.close");
    } catch {
      browser.kill();
    }
    await stopped;
  }
  socket?.close();
  if (server && server.exitCode === null) {
    const stopped = new Promise((done) => server.once("exit", done));
    server.kill();
    await stopped;
  }
  const checked = realpathSync(profile);
  assert.ok(checked.startsWith(realpathSync(recovery) + sep));
  rmSync(checked, { recursive: true, force: true });
}
