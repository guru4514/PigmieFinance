import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { writeFileSync } from "node:fs";
import { syntheticBrowser } from "./synthetic-browser.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const { Prisma } = require("../../pigmie-api/node_modules/@prisma/client");
const {
  calculateLoanSchedule,
  loanPreviewFingerprint,
} = require("../../pigmie-api/dist/modules/loans/utils/loan-preview.util.js");
const uuid = (number) =>
  `00000000-0000-4000-8000-${String(number).padStart(12, "0")}`;
const organizationId = uuid(1),
  staffId = uuid(2),
  customerId = uuid(3),
  productId = uuid(4),
  account = uuid(5);
const product = {
  id: productId,
  organizationId,
  name: "Synthetic monthly zero-fee",
  interestType: "flat",
  interestRateAnnual: new Prisma.Decimal(0),
  collectionFrequency: "monthly",
  minAmount: new Prisma.Decimal(0.01),
  maxAmount: new Prisma.Decimal(100000),
  minTenure: 1,
  maxTenure: 10000,
  processingFee: new Prisma.Decimal(0),
  lateFeeValue: new Prisma.Decimal(0),
  lateFeeType: "flat",
  isActive: true,
};
let browser;
let checkpoint = "isolated startup";
let broken = false;
let delayed = false;
let release;
let ready;
let accepted;
let attempted = 0;
const quote = (input) => {
  const calculation = calculateLoanSchedule({
    principal: input.principalAmount,
    annualRate: product.interestRateAnnual.toNumber(),
    interestType: product.interestType,
    frequency: product.collectionFrequency,
    tenure: input.tenure,
    startDate: input.estimatedStartDate,
  });
  return {
    input,
    product: {
      id: product.id,
      name: product.name,
      interestType: product.interestType,
      interestRateAnnual: product.interestRateAnnual.toString(),
      collectionFrequency: product.collectionFrequency,
    },
    dateBasis: "estimated_start_date",
    rounding: "INR_two_decimal_half_up",
    previewFingerprint: loanPreviewFingerprint(
      organizationId,
      input,
      product,
      calculation,
    ),
    ...calculation,
  };
};
async function respond(url, request) {
  if (url.pathname.endsWith("/auth/me"))
    return {
      body: {
        userType: "staff",
        id: staffId,
        organizationId,
        fullName: "Synthetic reviewer",
        branchId: null,
        role: "org_admin",
        twoFactorEnabled: true,
      },
    };
  if (url.pathname.endsWith("/customers"))
    return {
      body: {
        data: [
          {
            id: customerId,
            fullName: "Synthetic borrower",
            phone: "synthetic-only",
          },
        ],
      },
    };
  if (url.pathname.endsWith("/loan-products"))
    return { body: { data: [product] } };
  if (url.pathname.endsWith("/loans/preview")) {
    const result = quote(JSON.parse(request.postData));
    if (delayed) {
      ready();
      await new Promise((done) => {
        release = done;
      });
    }
    if (broken) result.totals.totalPayable = "1.00";
    return { body: result };
  }
  if (url.pathname.endsWith("/loans") && request.method === "POST") {
    const input = JSON.parse(request.postData);
    attempted++;
    if (input.previewFingerprint !== quote(input).previewFingerprint)
      return {
        status: 409,
        body: {
          error: {
            code: "CONFLICT",
            message:
              "Loan terms changed. Review a fresh preview before submitting.",
          },
        },
      };
    accepted = input;
    return { status: 201, body: { id: uuid(6), status: "pending_approval" } };
  }
  if (url.pathname.endsWith("/count")) return { body: { count: 0 } };
  return { body: { data: [] } };
}
const disabled = () =>
  browser.evaluate(
    "[...document.querySelectorAll('button')].find(button => button.textContent.trim() === 'Create Loan')?.disabled",
  );
const refresh = async () => {
  await browser.click("Preview repayment schedule");
  await browser.until(() =>
    browser.visible("Repayment preview — estimated dates"),
  );
};
try {
  browser = await syntheticBrowser(root, "loan-preview-browser", 4186, respond);
  await browser.session(account);
  await browser.navigate("/app/loans/new");
  await browser.until(() => browser.visible("Preview repayment schedule"));
  checkpoint = "integrated initial preview";
  assert.equal(await disabled(), true);
  for (const [selector, value] of [
    ["#loan-customer", customerId],
    ["#loan-product", productId],
    ["#loan-principal", "100.01"],
    ["#loan-tenure", "3"],
    ["#loan-estimated-date", "2024-01-31"],
  ])
    await browser.field(selector, value);
  await refresh();
  assert.equal(await disabled(), false);
  for (const text of [
    "₹100.01",
    "₹33.34",
    "₹33.33",
    "2024-02-29",
    "2024-03-31",
    "2024-04-30",
    "final schedule is saved",
  ])
    assert.ok(await browser.visible(text));
  await browser.evaluate(
    "document.querySelector('main').scrollTop = document.querySelector('main').scrollHeight",
  );
  const screenshot = await browser.call("Page.captureScreenshot", {
    format: "png",
    captureBeyondViewport: true,
  });
  writeFileSync(
    resolve(browser.recovery, "loan-preview-browser-check.png"),
    Buffer.from(screenshot.data, "base64"),
  );
  checkpoint = "changed inputs and rejected product changes";
  await browser.field("#loan-principal", "101.01");
  await browser.until(disabled);
  assert.ok(!(await browser.visible("Repayment preview — estimated dates")));
  await browser.field("#loan-principal", "100.01");
  await refresh();
  product.interestRateAnnual = new Prisma.Decimal(12.345);
  await browser.click("Create Loan");
  await browser.until(() => browser.visible("Submission was rejected"));
  assert.equal(await disabled(), true);
  assert.equal(accepted, undefined);
  assert.equal(attempted, 1);
  await refresh();
  assert.ok(await browser.visible("12.345% annual"));
  checkpoint = "outdated in-flight preview";
  await browser.field("#loan-principal", "200.01");
  delayed = true;
  const started = new Promise((done) => {
    ready = done;
  });
  await browser.click("Preview repayment schedule");
  await started;
  await browser.field("#loan-tenure", "4");
  release();
  delayed = false;
  await browser.until(() => browser.visible("The inputs or account changed"));
  assert.equal(await disabled(), true);
  assert.ok(!(await browser.visible("Repayment preview — estimated dates")));
  await refresh();
  checkpoint = "invalid server response";
  broken = true;
  await browser.click("Preview repayment schedule");
  await browser.until(() => browser.visible("Could not load a preview"));
  assert.equal(await disabled(), true);
  assert.ok(!(await browser.visible("Repayment preview — estimated dates")));
  broken = false;
  checkpoint = "reviewed application submission";
  await browser.field("#loan-principal", "100.01");
  await browser.field("#loan-tenure", "3");
  await refresh();
  await browser.click("Create Loan");
  await browser.until(() => !!accepted);
  assert.equal(accepted.principalAmount, 100.01);
  assert.equal(accepted.tenure, 3);
  assert.equal(accepted.estimatedStartDate, "2024-01-31");
  assert.equal(accepted.previewFingerprint, quote(accepted).previewFingerprint);
  assert.equal(accepted.startDate, undefined);
  await browser.until(() =>
    browser.evaluate("location.pathname === '/app/loans'"),
  );
  if (process.argv.includes("--check-navigation")) {
    checkpoint = "desktop/mobile calculator navigation";
    assert.ok(
      await browser.evaluate(
        "![...document.querySelectorAll('a')].some(link => link.getAttribute('href') === '/app/emi-calculator')",
      ),
    );
    await browser.call("Emulation.setDeviceMetricsOverride", {
      width: 390,
      height: 844,
      deviceScaleFactor: 1,
      mobile: true,
    });
    await browser.click("More");
    assert.ok(
      await browser.evaluate(
        "![...document.querySelectorAll('a')].some(link => link.getAttribute('href') === '/app/emi-calculator')",
      ),
    );
    await browser.navigate("/app/emi-calculator");
    await browser.until(() => browser.visible("EMI Calculator"));
    assert.ok(await browser.visible("Loan Parameters"));
  }
  const version = await browser.call("Browser.getVersion");
  console.log(
    `Loan preview UI passed in ${version.product}: exact server rows, estimated date labels, stale input/product/response rejection, fresh review and submission. API responses synthetic.`,
  );
} catch {
  console.error(
    `Loan preview browser failed at ${checkpoint}; raw page/provider diagnostics suppressed.`,
  );
  process.exitCode = 1;
} finally {
  release?.();
  if (browser) await browser.stop();
}
