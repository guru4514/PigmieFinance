import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import {
  existsSync,
  readFileSync,
  mkdirSync,
  rmSync,
  realpathSync,
} from "node:fs";
import { resolve, sep } from "node:path";
import { randomUUID } from "node:crypto";

/** Local headless test harness, always isolated and supplied dummy browser settings. */
export async function syntheticBrowser(root, prefix, port, respond) {
  const recovery = resolve(root, "../.recovery");
  mkdirSync(recovery, { recursive: true });
  const profile = resolve(recovery, `${prefix}-${randomUUID()}`);
  mkdirSync(profile);
  const buildDir = resolve(profile, "web-dist");
  let stopping = false;
  let browser,
    server,
    socket,
    nextId = 0;
  const pending = new Map();
  const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
  const until = async (test) => {
    const deadline = Date.now() + 30000;
    while (Date.now() < deadline) {
      if (await test()) return;
      await sleep(100);
    }
    throw new Error("Synthetic browser condition timed out");
  };
  const call = (method, params = {}) =>
    new Promise((done, reject) => {
      const id = ++nextId;
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error("Synthetic browser timeout"));
      }, 15000);
      pending.set(id, {
        done: (value) => {
          clearTimeout(timer);
          done(value);
        },
        reject: (reason) => {
          clearTimeout(timer);
          const error = new Error("Synthetic browser command failed");
          if (
            method === "Fetch.fulfillRequest" &&
            /Invalid InterceptionId|Invalid requestId|Invalid RequestId|No resource with given identifier/i.test(
              reason?.message ?? "",
            )
          )
            error.name = "SyntheticCanceledRequest";
          reject(error);
        },
      });
      socket.send(JSON.stringify({ id, method, params }));
    });
  const evaluate = async (expression) => {
    const output = await call("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    assert.ok(!output.exceptionDetails, "Synthetic browser evaluation failed");
    return output.result.value;
  };
  const stop = async () => {
    stopping = true;
    if (browser && browser.exitCode === null) {
      const exited = new Promise((done) => browser.once("exit", done));
      try {
        await call("Browser.close");
      } catch {
        browser.kill();
      }
      await exited;
    }
    socket?.close();
    if (server && server.exitCode === null) {
      const exited = new Promise((done) => server.once("exit", done));
      server.kill();
      await exited;
    }
    const checked = realpathSync(profile);
    assert.ok(checked.startsWith(realpathSync(recovery) + sep));
    rmSync(checked, { recursive: true, force: true });
  };
  let startupPhase = "build";
  try {
    const env = {};
    for (const key of ["PATH", "Path", "SystemRoot", "TEMP", "TMP"])
      if (process.env[key]) env[key] = process.env[key];
    Object.assign(env, {
      APP_ENV: "staging",
      VITE_SUPABASE_URL: "https://example.supabase.co",
      VITE_SUPABASE_ANON_KEY: "sb_publishable_dummy_browser_test",
      VITE_API_URL: "/api/v1",
    });
    execFileSync(
      process.execPath,
      [
        resolve(root, "node_modules/vite/bin/vite.js"),
        "build",
        "--outDir",
        buildDir,
      ],
      { cwd: root, env, stdio: "pipe", timeout: 120000, windowsHide: true },
    );
    const origin = `http://127.0.0.1:${port}`;
    startupPhase = "preview startup";
    server = spawn(
      process.execPath,
      [
        resolve(root, "node_modules/vite/bin/vite.js"),
        "preview",
        "--outDir",
        buildDir,
        "--host",
        "127.0.0.1",
        "--port",
        String(port),
        "--strictPort",
      ],
      { cwd: root, env, stdio: "ignore", windowsHide: true },
    );
    await until(async () => {
      try {
        return (await fetch(origin)).ok;
      } catch {
        return false;
      }
    });
    const executable = [
      "C:/Program Files/Google/Chrome/Application/chrome.exe",
      "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    ].find(existsSync);
    assert.ok(executable, "Desktop Chromium required");
    startupPhase = "Chromium startup";
    browser = spawn(
      executable,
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
    const active = resolve(profile, "DevToolsActivePort");
    await until(() => existsSync(active));
    const debugPort = readFileSync(active, "utf8").split("\n")[0];
    const targets = await (
      await fetch(`http://127.0.0.1:${debugPort}/json/list`)
    ).json();
    startupPhase = "debugger connection";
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
        const command = pending.get(event.id);
        pending.delete(event.id);
        if (event.error) command?.reject(event.error);
        else command?.done(event.result);
      }
      if (event.method === "Fetch.requestPaused")
        void (async () => {
          const url = new URL(event.params.request.url);
          const result =
            url.hostname === "127.0.0.1"
              ? await respond(url, event.params.request)
              : { status: 503, body: { message: "Synthetic provider denied" } };
          await call("Fetch.fulfillRequest", {
            requestId: event.params.requestId,
            responseCode: result.status ?? 200,
            responseHeaders: [
              { name: "Content-Type", value: "application/json" },
            ],
            body: Buffer.from(JSON.stringify(result.body)).toString("base64"),
          });
        })().catch((error) => {
          // Offline emulation/navigation may cancel an intercepted request before fulfillment.
          if (!stopping && error.name !== "SyntheticCanceledRequest") {
            console.error(
              JSON.stringify({
                fixtureResponseFailed: true,
                assertion: error.name === "AssertionError",
                protocol: error.message === "Synthetic browser command failed",
              }),
            );
            process.exitCode = 1;
          }
        });
    });
    await call("Network.enable");
    startupPhase = "initial browser page";
    // API interception is distinct from the existing service-worker recovery test.
    await call("Network.setBypassServiceWorker", { bypass: true });
    await call("Fetch.enable", {
      patterns: [{ urlPattern: "*api/v1/*" }, { urlPattern: "https://*" }],
    });
    await call("Emulation.setDeviceMetricsOverride", {
      width: 1440,
      height: 1100,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await call("Page.navigate", { url: `${origin}/login` });
    await until(() =>
      evaluate('!!document.querySelector("input[type=password]")'),
    );
    return {
      call,
      evaluate,
      until,
      stop,
      recovery,
      newTab: async (path) => {
        const { targetId } = await call("Target.createTarget", {
          url: "about:blank",
        });
        const targets = await (
          await fetch(`http://127.0.0.1:${debugPort}/json/list`)
        ).json();
        const connection = new WebSocket(
          targets.find((target) => target.id === targetId).webSocketDebuggerUrl,
        );
        await new Promise((done, reject) => {
          connection.addEventListener("open", done, { once: true });
          connection.addEventListener("error", reject, { once: true });
        });
        let sequence = 0;
        const commands = new Map();
        connection.addEventListener("message", ({ data }) => {
          const event = JSON.parse(String(data));
          if (!event.id) return;
          const command = commands.get(event.id);
          commands.delete(event.id);
          if (event.error)
            command?.reject(new Error("Synthetic second-tab command failed"));
          else command?.done(event.result);
        });
        const tabCall = (method, params = {}) =>
          new Promise((done, reject) => {
            const id = ++sequence;
            commands.set(id, { done, reject });
            connection.send(JSON.stringify({ id, method, params }));
          });
        await tabCall("Network.enable");
        await tabCall("Network.setBlockedURLs", {
          urls: ["*api/v1/*", "*supabase.co*"],
        });
        await tabCall("Page.navigate", { url: origin + path });
        return {
          call: tabCall,
          evaluate: async (expression) => {
            const output = await tabCall("Runtime.evaluate", {
              expression,
              awaitPromise: true,
              returnByValue: true,
            });
            assert.ok(
              !output.exceptionDetails,
              "Synthetic second-tab evaluation failed",
            );
            return output.result.value;
          },
          close: async () => {
            connection.close();
            await call("Target.closeTarget", { targetId });
          },
        };
      },
      navigate: (path) => call("Page.navigate", { url: origin + path }),
      visible: (phrase) =>
        evaluate(`document.body.innerText.includes(${JSON.stringify(phrase)})`),
      click: (label) =>
        evaluate(
          `(() => { const button = [...document.querySelectorAll('button')].find(element => element.textContent.trim() === ${JSON.stringify(label)}); if (!button || button.disabled) throw new Error('Button unavailable'); button.click(); })()`,
        ),
      field: (selector, value) =>
        evaluate(
          `(() => { const input = document.querySelector(${JSON.stringify(selector)}); const prototype = input instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(prototype, 'value').set.call(input, ${JSON.stringify(value)}); input.dispatchEvent(new Event('input', { bubbles: true })); input.dispatchEvent(new Event('change', { bubbles: true })); })()`,
        ),
      session: (id) =>
        evaluate(`(() => {
        const encode = value => btoa(JSON.stringify(value)).replace(/=/g, '').replace(/\\+/g, '-').replace(/\\//g, '_');
        const token = encode({ alg: 'HS256', typ: 'JWT' }) + '.' + encode({ sub: ${JSON.stringify(id)}, exp: 4070908800, aal: 'aal2', role: 'authenticated' }) + '.synthetic_signature';
        localStorage.setItem('sb-example-auth-token', JSON.stringify({ access_token: token, refresh_token: 'synthetic_refresh', expires_at: 4070908800, expires_in: 3600, token_type: 'bearer', user: { id: ${JSON.stringify(id)}, aud: 'authenticated', role: 'authenticated', email: 'synthetic@example.invalid', app_metadata: {}, user_metadata: {}, created_at: '2026-10-14T00:00:00Z' } }));
      })()`),
    };
  } catch (error) {
    await stop();
    throw new Error(`Synthetic browser setup failed during ${startupPhase}`, {
      cause: error,
    });
  }
}
