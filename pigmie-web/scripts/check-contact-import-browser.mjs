import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { writeFileSync, unlinkSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { syntheticBrowser } from "./synthetic-browser.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const require = createRequire(import.meta.url);
const {
  ContactImportWorkflow,
} = require("../../pigmie-api/dist/modules/customers/contact-import.workflow.js");
const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const user = {
  type: "staff",
  id: uuid(1),
  organizationId: uuid(2),
  role: "org_admin",
  branchId: null,
};
const account = uuid(3),
  otherAccount = uuid(4);
let alternate = false,
  previewCalls = 0,
  commitCalls = 0,
  loseResponse = false,
  delayed = false,
  release;
let customers = [],
  receipts = [];
const attempts = [];
const tx = {
  $executeRaw: async () => 0,
  $queryRaw: async (sql) =>
    customers.filter((customer) => sql.values.includes(customer.phone)),
  staff: { findFirst: async () => ({ ...user, isActive: true }) },
  customer: {
    createMany: async ({ data }) => {
      customers.push(...data);
      return { count: data.length };
    },
    count: async ({ where }) =>
      customers.filter((customer) => where.id.in.includes(customer.id)).length,
  },
  auditLog: {
    findFirst: async ({ where }) =>
      receipts.find((receipt) => receipt.id === where.id) ?? null,
    create: async ({ data }) => {
      receipts.push(data);
      return data;
    },
  },
};
const workflow = new ContactImportWorkflow(
  { run: async (_org, fn) => fn(tx) },
  async () => ({ branchId: null, assignedAgentId: null }),
);
async function respond(url, request) {
  if (url.pathname.endsWith("/auth/me"))
    return {
      body: {
        userType: "staff",
        id: alternate ? uuid(5) : user.id,
        organizationId: alternate ? uuid(6) : user.organizationId,
        fullName: alternate
          ? "Other synthetic administrator"
          : "Synthetic administrator",
        role: "org_admin",
        branchId: null,
        twoFactorEnabled: true,
      },
    };
  if (url.pathname.endsWith("/customers/import/preview")) {
    previewCalls++;
    const dto = JSON.parse(request.postData);
    const result = await workflow.preview(user.organizationId, dto, user);
    if (delayed)
      await new Promise((done) => {
        release = done;
      });
    return { body: result };
  }
  if (url.pathname.endsWith("/customers/import/commit")) {
    commitCalls++;
    const dto = JSON.parse(request.postData);
    attempts.push(dto);
    const result = await workflow.commit(user.organizationId, dto, user);
    if (loseResponse) {
      loseResponse = false;
      return {
        status: 503,
        body: {
          error: {
            code: "SERVICE_UNAVAILABLE",
            message: "Synthetic response interruption after commit",
          },
        },
      };
    }
    return { status: 201, body: result };
  }
  if (url.pathname.endsWith("/count")) return { body: { count: 0 } };
  return { body: { data: [] } };
}
let browser,
  checkpoint = "isolated browser startup";
const files = [];
const load = async (text) => {
  const path = resolve(
    browser.recovery,
    `contact-import-csv-${randomUUID()}.csv`,
  );
  files.push(path);
  writeFileSync(path, text, { flag: "wx" });
  const { root: document } = await browser.call("DOM.getDocument");
  const { nodeId } = await browser.call("DOM.querySelector", {
    nodeId: document.nodeId,
    selector: "#contact-import-file",
  });
  await browser.call("DOM.setFileInputFiles", { nodeId, files: [path] });
};
const acknowledge = () =>
  browser.evaluate("document.querySelector('input[type=checkbox]').click()");
const disabled = () =>
  browser.evaluate(
    "(() => { const button=[...document.querySelectorAll('button')].find(button=>button.textContent.trim()==='Import reviewed contacts');return !button || button.disabled;})()",
  );
const csv =
  "fullName,phone,notes\nSynthetic CSV Contact,001234567890,ignored after review\nSynthetic CSV Contact,001234567890,repeated source record\n";
try {
  browser = await syntheticBrowser(
    root,
    "contact-import-browser",
    4193,
    respond,
  );
  await browser.session(account);
  await browser.navigate("/app/customers/import");
  await browser.until(() => browser.visible("Import Contacts"));
  checkpoint = "financial columns blocked before requests";
  await load("fullName,phone,Opening Balance\nSynthetic,1234567890,100\n");
  await browser.until(() =>
    browser.visible("Financial columns are not enabled"),
  );
  assert.equal(previewCalls, 0);
  assert.equal(commitCalls, 0);
  checkpoint = "invalid rows retained and commit blocked";
  await load(
    "fullName,phone\nSynthetic Valid,001234567890\nSynthetic Missing Phone,\n",
  );
  await browser.until(() => browser.visible("2 records"));
  await browser.click("Preview import");
  await browser.until(() => browser.visible("Invalid phone."));
  assert.equal(await disabled(), true);
  assert.equal(customers.length, 0);
  await browser.click("Choose another file");
  checkpoint = "mapping and explicit ignored-column acknowledgement";
  await load(csv);
  await browser.until(() => browser.visible("2 records"));
  const before = previewCalls;
  await browser.click("Preview import");
  await browser.until(() =>
    browser.visible("Review and confirm the columns that will be ignored"),
  );
  assert.equal(previewCalls, before);
  await acknowledge();
  await browser.click("Preview import");
  await browser.until(() => browser.visible("Repeated row — skip"));
  assert.equal(await disabled(), false);
  await browser.field('select[aria-label="Map phone"]', "");
  assert.equal(await disabled(), true);
  await browser.field('select[aria-label="Map phone"]', "phone");
  await acknowledge();
  await browser.click("Preview import");
  await browser.until(() => browser.visible("Repeated row — skip"));
  const image = await browser.call("Page.captureScreenshot", {
    format: "png",
    captureBeyondViewport: true,
  });
  writeFileSync(
    resolve(browser.recovery, "contact-import-browser-check.png"),
    Buffer.from(image.data, "base64"),
  );
  checkpoint = "lost response and same-operation retry";
  loseResponse = true;
  await browser.click("Import reviewed contacts");
  await browser.until(() =>
    browser.visible("The previous request is unconfirmed"),
  );
  assert.equal(customers.length, 1);
  assert.equal(receipts.length, 1);
  assert.equal(
    await browser.evaluate(
      "document.querySelector('#contact-import-file').disabled",
    ),
    true,
  );
  await browser.click("Check or retry this import");
  await browser.until(() =>
    browser.visible("Recovered the earlier committed result"),
  );
  assert.equal(customers.length, 1);
  assert.equal(receipts.length, 1);
  assert.equal(commitCalls, 2);
  assert.deepEqual(attempts[0], attempts[1]);
  assert.equal(attempts[0].expectedOrganizationId, user.organizationId);
  assert.equal(attempts[0].expectedActorId, user.id);
  assert.equal(attempts[0].kind, "contacts");
  assert.ok(attempts[0].rows.every((row) => !("notes" in row.values)));
  checkpoint = "reload and identical source receipt recovery";
  await browser.call("Page.reload");
  await browser.until(() => browser.visible("Import Contacts"));
  await load(csv);
  await browser.until(() => browser.visible("2 records"));
  await acknowledge();
  await browser.click("Preview import");
  await browser.until(() =>
    browser.visible("Recovered the earlier committed result"),
  );
  assert.equal(customers.length, 1);
  assert.equal(commitCalls, 2);
  await browser.click("Choose another file");
  checkpoint = "account change rejects stale in-flight preview";
  await load("fullName,phone\nPrior account source,001234567891\n");
  await browser.until(() => browser.visible("1 records"));
  delayed = true;
  await browser.click("Preview import");
  await browser.until(() => !!release);
  alternate = true;
  await browser.session(otherAccount);
  await browser.evaluate(
    "(() => { const channel = new BroadcastChannel('sb-example-auth-token');channel.postMessage({event:'SIGNED_IN',session:JSON.parse(localStorage.getItem('sb-example-auth-token'))});setTimeout(()=>channel.close(),100);})()",
  );
  await browser.until(() => browser.visible("Other synthetic administrator"));
  release();
  delayed = false;
  await browser.until(() =>
    browser.evaluate(
      "document.querySelector('#contact-import-file')?.files.length===0",
    ),
  );
  assert.equal(await browser.visible("Prior account source"), false);
  assert.equal(await browser.visible("Review contact import"), false);
  assert.equal(customers.length, 1);
  assert.equal(commitCalls, 2);
  console.log(
    JSON.stringify({
      desktopContactImportVerified: true,
      financialColumnsBlocked: true,
      invalidRowsRetained: true,
      mappingReviewRequired: true,
      duplicatesVisible: true,
      lostResponseRetrySingleCommit: true,
      reloadReceiptRecovery: true,
      accountSwitchStaleResponseDenied: true,
      realProviderRequests: 0,
      realDataImported: false,
    }),
  );
} catch {
  console.error(
    `Contact import desktop check failed at ${checkpoint}; browser/request details suppressed.`,
  );
  process.exitCode = 1;
} finally {
  release?.();
  await browser?.stop();
  for (const path of files)
    try {
      unlinkSync(path);
    } catch {
      process.exitCode = 1;
    }
}
