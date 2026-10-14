import assert from "node:assert/strict";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { syntheticBrowser } from "./synthetic-browser.mjs";
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
let activeStaff = 2;
let browser,
  phase = "startup",
  requests = 0,
  originalId;
const inspectQueue = `new Promise((done,reject)=>{const req=indexedDB.open('pigmie-offline',1);req.onsuccess=()=>{const db=req.result;const read=db.transaction('pending-collections').objectStore('pending-collections').getAll();read.onsuccess=()=>{db.close();done(read.result.map(r=>({id:r.clientGeneratedId,amount:r.amount})));};read.onerror=reject;};req.onerror=reject;})`;
try {
  browser = await syntheticBrowser(
    resolve(dirname(fileURLToPath(import.meta.url)), ".."),
    "offline-form",
    4192,
    async (url, request) => {
      if (url.pathname.endsWith("/auth/me"))
        return {
          body: {
            userType: "staff",
            id: id(activeStaff),
            organizationId: id(3),
            branchId: null,
            role: "agent",
            fullName: "Synthetic agent",
            twoFactorEnabled: true,
          },
        };
      if (url.pathname.endsWith("/collections/offline-assigned"))
        return {
          body: [
            {
              loanId: id(4),
              loanCode: "SYN-FORM",
              customer: { fullName: "Synthetic borrower" },
              totalRemaining: 125.25,
            },
          ],
        };
      if (url.pathname.endsWith("/collections/due-today"))
        return {
          body: [
            {
              loanId: id(4),
              customer: { fullName: "Synthetic borrower" },
              todayExpected: 125.25,
              overdueAmount: 0,
              totalRemaining: 125.25,
              collectedToday: 0,
              visitedToday: false,
            },
          ],
        };
      if (url.pathname.endsWith("/collections") && request.method === "POST") {
        requests++;
        const payload = JSON.parse(request.postData);
        assert.equal(payload.clientGeneratedId, originalId);
        assert.equal(payload.amount, 125.25);
        return {
          body: {
            status: "created",
            collection: {
              ...payload,
              id: id(6),
              organizationId: id(3),
              collectedById: id(2),
              receiptNumber: null,
            },
          },
        };
      }
      return { body: [] };
    },
  );
  await browser.session(id(1));
  await browser.navigate("/offline-collections");
  await browser.until(() =>
    browser.evaluate(
      "(async()=>!!(await navigator.serviceWorker.getRegistration())?.active)()",
    ),
  );
  await browser.call("Page.reload");
  await browser.navigate("/app/collections/today");
  await browser.until(() => browser.visible("Synthetic borrower"));
  phase = "clear preparation requirement and connected preparation";
  await browser.until(() =>
    browser.visible("Preparation required for offline recording"),
  );
  await browser.call("Network.emulateNetworkConditions", {
    offline: true,
    latency: 0,
    downloadThroughput: -1,
    uploadThroughput: -1,
  });
  await browser.until(() =>
    browser.evaluate(
      "[...document.querySelectorAll('button')].find(b=>b.textContent==='Prepare offline work').disabled",
    ),
  );
  assert(await browser.visible("Reconnect to prepare or renew access"));
  await browser.call("Network.emulateNetworkConditions", {
    offline: false,
    latency: 0,
    downloadThroughput: -1,
    uploadThroughput: -1,
  });
  await browser.until(() =>
    browser.evaluate(
      "![...document.querySelectorAll('button')].find(b=>b.textContent==='Prepare offline work').disabled",
    ),
  );
  await browser.click("Prepare offline work");
  await browser.until(() => browser.visible("Ready offline until"));
  assert(await browser.visible("1 assigned loan entries prepared"));
  await browser.evaluate(
    "[...document.querySelectorAll('h3')].find(e=>e.textContent==='Synthetic borrower').click()",
  );
  await browser.until(() =>
    browser.visible("Photo, location and note are optional"),
  );
  await browser.call("Network.emulateNetworkConditions", {
    offline: true,
    latency: 0,
    downloadThroughput: -1,
    uploadThroughput: -1,
  });
  await browser.until(() => browser.evaluate("navigator.onLine===false"));
  phase = "ordinary form immediate durable offline save";
  await browser.click("Collect");
  await browser.until(() =>
    browser.visible("Saved on this device — provisional"),
  );
  const rows = await browser.evaluate(inspectQueue);
  assert.equal(rows.length, 1);
  originalId = rows[0].id;
  assert.equal(rows[0].amount, 125.25);
  assert.equal(requests, 0);
  phase = "offline reload and receipt recovery";
  // This test exercises actual service-worker navigation, unlike API-only fixtures.
  await browser.call("Network.setBypassServiceWorker", { bypass: false });
  await browser.call("Page.reload");
  await browser.until(() =>
    browser.visible("Connect to recover your workspace"),
  );
  await browser.until(() =>
    browser.visible("1 collection(s) saved on this device"),
  );
  await browser.navigate("/offline-collections");
  await browser.until(() => browser.visible("Provisional payment ₹125.25"));
  assert.deepEqual(await browser.evaluate(inspectQueue), rows);
  phase = "reconnection original identifier synchronization";
  // Return to API interception only after proving real worker-controlled cold navigation.
  await browser.call("Network.setBypassServiceWorker", { bypass: true });
  await browser.call("Network.emulateNetworkConditions", {
    offline: false,
    latency: 0,
    downloadThroughput: -1,
    uploadThroughput: -1,
  });
  await browser.until(() => browser.evaluate("navigator.onLine===true"));
  await browser.click("Synchronize saved work");
  await browser.until(
    async () =>
      requests === 1 && (await browser.evaluate(inspectQueue)).length === 0,
  );
  assert.equal(requests, 1);
  phase = "readiness expiration and account isolation";
  await browser.navigate("/app/collections/today");
  await browser.until(() => browser.visible("Ready offline until"));
  await browser.evaluate(
    `new Promise((done,reject)=>{const req=indexedDB.open('pigmie-assigned-offline',1);req.onsuccess=()=>{const db=req.result;const tx=db.transaction('assigned','readwrite');const store=tx.objectStore('assigned');const read=store.get('${id(1)}');read.onsuccess=()=>{store.put({...read.result,expiresAt:Date.now()+1500},'${id(1)}');};tx.oncomplete=()=>{db.close();window.dispatchEvent(new Event('focus'));done(true);};tx.onerror=reject;};req.onerror=reject;})`,
  );
  await browser.until(() =>
    browser.visible("Preparation required for offline recording"),
  );
  await browser.click("Prepare offline work");
  await browser.until(() => browser.visible("Ready offline until"));
  activeStaff = 99;
  await browser.session(id(99));
  await browser.call("Page.reload");
  await browser.until(() =>
    browser.visible("Preparation required for offline recording"),
  );
  assert(!(await browser.visible("Ready offline until")));
  assert.equal(requests, 1);
  console.log(
    "PASS: ordinary form commits offline before acknowledgement, survives reload with original ID, recovers pending entry and syncs once on reconnect; preparation required/ready/offline states, expiry and account isolation; isolated desktop synthetic evidence",
  );
} catch {
  console.error(
    `Offline form browser verification failed during ${phase}; details suppressed`,
  );
  process.exitCode = 1;
  if (browser)
    console.error(
      JSON.stringify(
        await browser
          .evaluate(
            `({localSaveShown:document.body.innerText.includes('Saved on this device'),readinessError:document.body.innerText.includes('Offline readiness expired'),saving:document.body.innerText.includes('Saving'),mounted:!!document.querySelector('#root')?.children.length,controlled:!!navigator.serviceWorker?.controller,cacheAvailable:typeof caches !== 'undefined',path:location.pathname})`,
          )
          .catch(() => ({ diagnosticsUnavailable: true })),
      ),
    );
} finally {
  await browser?.stop();
}
