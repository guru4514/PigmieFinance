import assert from "node:assert/strict";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { syntheticBrowser } from "./synthetic-browser.mjs";
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
let denied = false;
let collectionRequests = 0;
let savedIdentifier;
let browser;
let phase = "startup";
try {
  browser = await syntheticBrowser(
    root,
    "offline-workspace",
    4187,
    async (url, request) => {
      if (url.pathname.endsWith("/auth/me"))
        return {
          body: {
            userType: "staff",
            id: id(2),
            organizationId: id(3),
            fullName: "Synthetic agent",
            branchId: null,
            role: "agent",
            twoFactorEnabled: true,
          },
        };
    if (url.pathname.endsWith("/collections/offline-assigned"))
        return {
          body: [
            {
              loanId: id(4),
              loanCode: "SYN-OFF",
              customer: { fullName: "Synthetic borrower" },
              totalRemaining: 125.25,
            },
          ],
        };
      if (url.pathname.endsWith("/collections") && request.method === "POST") {
        collectionRequests++;
        assert.equal(
          JSON.parse(request.postData).clientGeneratedId,
          savedIdentifier,
        );
        assert.equal(denied, true);
        return { status: 403, body: { message: "Loan is no longer assigned" } };
      }
      return { status: 503, body: { message: "Synthetic unavailable" } };
    },
  );
  await browser.session(id(1));
  await browser.navigate("/offline-collections");
  await browser.until(() =>
    browser.evaluate(
      "(async () => !!(await navigator.serviceWorker.getRegistration())?.active)()",
    ),
  );
  await browser.call("Page.reload");
  phase = "preparation";
  await browser.until(() => browser.visible("Prepare assigned data"));
  await browser.until(() =>
    browser.evaluate(
      "![...document.querySelectorAll('button')].find(b => b.textContent === 'Prepare assigned data').disabled",
    ),
  );
  await browser.click("Prepare assigned data");
  await browser.until(() => browser.visible("Prepared 1 loans"));
  assert(await browser.visible("Synthetic borrower"));
  phase = "outbox storage failure";
  await browser.call("Network.emulateNetworkConditions", {
    offline: true,
    latency: 0,
    downloadThroughput: -1,
    uploadThroughput: -1,
  });
  await browser.until(() =>
    browser.evaluate(
      "![...document.querySelectorAll('button')].find(b => b.textContent === 'Save provisional cash payment').disabled",
    ),
  );
  await browser.evaluate(
    "window.originalCollectionAdd = IDBObjectStore.prototype.add; IDBObjectStore.prototype.add = function () { throw new DOMException('Synthetic disk failure: collection not saved', 'QuotaExceededError'); };",
  );
  await browser.click("Save provisional cash payment");
  await browser.until(() => browser.visible("collection not saved"));
  await browser.until(() => browser.visible("Not ready for offline recording"));
  assert(!(await browser.visible("Provisional payment ₹125.25")));
  await browser.evaluate(
    "IDBObjectStore.prototype.add = window.originalCollectionAdd",
  );
  await browser.call("Network.emulateNetworkConditions", {
    offline: false,
    latency: 0,
    downloadThroughput: -1,
    uploadThroughput: -1,
  });
  await browser.until(() =>
    browser.evaluate(
      "![...document.querySelectorAll('button')].find(b => b.textContent === 'Prepare assigned data').disabled",
    ),
  );
  await browser.click("Prepare assigned data");
  await browser.until(() => browser.visible("Prepared 1 loans"));
  const second = await browser.newTab("/offline-collections");
  phase = "second tab preparation";
  await browser.until(() =>
    second.evaluate("document.body.innerText.includes('Synthetic borrower')"),
  );
  await second.call("Network.emulateNetworkConditions", {
    offline: true,
    latency: 0,
    downloadThroughput: -1,
    uploadThroughput: -1,
  });
  // CDP connection remains enabled to inspect actual DOM and IndexedDB while API transport is offline.
  await browser.call("Network.emulateNetworkConditions", {
    offline: true,
    latency: 0,
    downloadThroughput: -1,
    uploadThroughput: -1,
  });
  phase = "two-tab local recording";
  await browser.until(() =>
    browser.evaluate(
      "![...document.querySelectorAll('button')].find(b => b.textContent === 'Save provisional cash payment').disabled",
    ),
  );
  await browser.until(() =>
    second.evaluate(
      "![...document.querySelectorAll('button')].find(b => b.textContent === 'Save provisional cash payment').disabled",
    ),
  );
  await Promise.all([
    browser.click("Save provisional cash payment"),
    second.evaluate(
      "[...document.querySelectorAll('button')].find(b => b.textContent === 'Save provisional cash payment').click()",
    ),
  ]);
  await browser.until(() => browser.visible("Provisional payment ₹125.25"));
  assert(
    await browser.evaluate(
      "[...document.querySelectorAll('button')].find(b => b.textContent === 'Save provisional cash payment').disabled",
    ),
  );
  await browser.until(() =>
    second.evaluate(
      "document.body.innerText.includes('Provisional payment ₹125.25')",
    ),
  );
  assert.equal(
    await browser.evaluate(
      `new Promise((done, reject) => { const request = indexedDB.open('pigmie-offline', 1); request.onsuccess = () => { const db = request.result; const tx = db.transaction('pending-collections'); const read = tx.objectStore('pending-collections').getAll(); read.onsuccess = () => { db.close(); done(read.result.length); }; read.onerror = reject; }; request.onerror = reject; })`,
    ),
    1,
  );
  savedIdentifier = await browser.evaluate(
    `new Promise((done, reject) => { const request = indexedDB.open('pigmie-offline', 1); request.onsuccess = () => { const db = request.result; const read = db.transaction('pending-collections').objectStore('pending-collections').getAll(); read.onsuccess = () => { db.close(); done(read.result[0].clientGeneratedId); }; read.onerror = reject; }; request.onerror = reject; })`,
  );
  await browser.evaluate(
    "window.pigmieLockRelease = null; void navigator.locks.request('pigmie:offline-test', () => new Promise(done => { window.pigmieLockRelease = done; }));",
  );
  phase = "cross-tab locks";
  await browser.until(() => browser.evaluate("!!window.pigmieLockRelease"));
  await second.evaluate(
    "window.pigmieLockEntered = false; void navigator.locks.request('pigmie:offline-test', () => { window.pigmieLockEntered = true; });",
  );
  assert.equal(await second.evaluate("window.pigmieLockEntered"), false);
  await browser.evaluate("window.pigmieLockRelease()");
  await browser.until(() => second.evaluate("window.pigmieLockEntered"));
  denied = true;
  phase = "reassignment conflict";
  await second.evaluate(
    `window.releaseSyncLock = null; void navigator.locks.request(${JSON.stringify(`pigmie:sync:${id(1)}:${id(3)}:${id(2)}`)}, () => new Promise(done => { window.releaseSyncLock = done; }));`,
  );
  await browser.until(() => second.evaluate("!!window.releaseSyncLock"));
  await browser.call("Network.emulateNetworkConditions", {
    offline: false,
    latency: 0,
    downloadThroughput: -1,
    uploadThroughput: -1,
  });
  await browser.until(() =>
    browser.evaluate(
      "![...document.querySelectorAll('button')].find(b => b.textContent === 'Synchronize saved work').disabled",
    ),
  );
  await browser.click("Synchronize saved work");
  await browser.until(() =>
    browser.evaluate(
      "[...document.querySelectorAll('button')].find(b => b.textContent === 'Synchronize saved work').disabled",
    ),
  );
  assert.equal(collectionRequests, 0);
  await second.evaluate("window.releaseSyncLock()");
  await browser.until(() => browser.visible("Loan is no longer assigned"));
  await browser.until(() => browser.visible("Not ready for offline recording"));
  assert(!(await browser.visible("Synthetic borrower")));
  assert(await browser.visible("do not delete or re-enter it"));
  assert.equal(collectionRequests, 1);
  await browser.until(() =>
    second.evaluate(
      "document.body.innerText.includes('Not ready for offline recording') && document.body.innerText.includes('Loan is no longer assigned')",
    ),
  );
  await second.close();
  console.log(
    "PASS: desktop preparation, storage-write failure blocks readiness without claiming a save, two-tab offline exclusion/updates and Web Locks, retained reassignment conflict",
  );
} catch {
  console.error(
    `Offline workspace browser verification failed during ${phase}; raw browser/provider details suppressed.`,
  );
  process.exitCode = 1;
  if (browser)
    console.error(
      JSON.stringify(
        await browser
          .evaluate(
            `(async () => ({
    controlled: !!navigator.serviceWorker.controller,
    registered: !!(await navigator.serviceWorker.getRegistration()),
    active: !!(await navigator.serviceWorker.getRegistration())?.active,
    mounted: !!document.querySelector('#root')?.children.length,
    prepared: document.body.innerText.includes('Prepared 1 loans'),
    shellWarning: document.body.innerText.includes('offline app shell is installed')
  }))()`,
          )
          .catch(() => ({ diagnosticsUnavailable: true })),
      ),
    );
} finally {
  await browser?.stop();
}
