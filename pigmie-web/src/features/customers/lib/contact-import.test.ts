import { describe, expect, it } from "vitest";
import {
  checkImportPreview,
  checkImportReceipt,
  defaultContactMapping,
  mapContactRows,
  parseContactCsv,
} from "./contact-import";
describe("contact CSV review and result contracts", () => {
  it("maps headers explicitly and preserves leading zeroes and quoted addresses", () => {
    const csv = parseContactCsv(
      'Full Name,Phone,Address\nKumari,0012345678,"Street, House 2"\n',
    );
    expect(
      mapContactRows(csv, defaultContactMapping(csv.headers), false),
    ).toEqual([
      {
        row: 2,
        values: {
          fullName: "Kumari",
          phone: "0012345678",
          address: "Street, House 2",
        },
      },
    ]);
  });
  it("retains nonblank invalid records instead of filtering people out", () => {
    const csv = parseContactCsv(
      "fullName,phone\nName,1234567890\nMissing phone,\n",
    );
    expect(
      mapContactRows(csv, defaultContactMapping(csv.headers), false),
    ).toHaveLength(2);
  });
  it("blocks malformed, too-wide, repeated-header and oversized files", () => {
    for (const source of [
      'name,phone\n"broken,1',
      "name,name\nA,B",
      "name,phone\nA,1,extra",
      "x".repeat(1024 * 1024 + 1),
    ])
      expect(() => parseContactCsv(source)).toThrow();
  });
  it("blocks financial columns even when they might be ignored by a contact mapping", () => {
    for (const field of [
      "Opening Balance",
      "loan_amount",
      "Principal",
      "interest",
      "payment",
      "installment",
    ])
      expect(() =>
        parseContactCsv(`name,phone,${field}\nA,1234567890,100`),
      ).toThrow("Financial");
  });
  it("requires explicit ignored-column review and unique required mappings", () => {
    const csv = parseContactCsv("name,phone,notes\nA,1234567890,test");
    const mapping = defaultContactMapping(csv.headers);
    expect(() => mapContactRows(csv, mapping, false)).toThrow("ignored");
    expect(mapContactRows(csv, mapping, true)[0].values).not.toHaveProperty(
      "notes",
    );
    expect(() =>
      mapContactRows(csv, ["fullName", "fullName", "phone"], true),
    ).toThrow();
    expect(() => mapContactRows(csv, ["fullName", "", ""], true)).toThrow();
  });
  const rows = [{ row: 2, values: { fullName: "A", phone: "1234567890" } }];
  const receipt = {
    kind: "contacts",
    batchId: "00000000-0000-5000-8000-000000000001",
    committedAt: "2026-10-15T00:00:00.000Z",
    replayed: true,
    totalRows: 1,
    successCount: 1,
    skippedCount: 0,
    results: [
      {
        row: 2,
        status: "created",
        customerId: "00000000-0000-4000-8000-000000000002",
      },
    ],
  };
  it("accepts an exact recovered receipt but rejects misleading counts/row identities", () => {
    expect(checkImportReceipt(receipt, rows).replayed).toBe(true);
    expect(() =>
      checkImportReceipt({ ...receipt, successCount: 2 }, rows),
    ).toThrow();
    expect(() =>
      checkImportReceipt(receipt, [{ ...rows[0], row: 3 }]),
    ).toThrow();
  });
  it("cannot enable submission from an invalid or malformed preview", () => {
    const preview = {
      kind: "contacts",
      batchId: receipt.batchId,
      fingerprint: "1".repeat(64),
      canCommit: false,
      newCount: 0,
      skippedCount: 0,
      rows: [
        {
          row: 2,
          status: "invalid",
          contact: null,
          errors: ["Invalid phone."],
        },
      ],
    };
    expect(checkImportPreview(preview, rows).canCommit).toBe(false);
    expect(() =>
      checkImportPreview({ ...preview, canCommit: true }, rows),
    ).toThrow();
    expect(() =>
      checkImportPreview({ ...preview, fingerprint: "invalid" }, rows),
    ).toThrow();
  });
});
