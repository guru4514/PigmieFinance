import Papa from "papaparse";
import { z } from "zod";

export const contactFields = [
  "fullName",
  "phone",
  "email",
  "address",
  "branchId",
  "assignedAgentId",
] as const;
export type ContactField = (typeof contactFields)[number];
export type ColumnMapping = (ContactField | "")[];
export type ContactCsv = { headers: string[]; records: string[][] };
export type ImportRow = { row: number; values: Record<string, string> };
const label = (value: string) =>
  value
    .trim()
    .toLowerCase()
    .replace(/[\s_-]/g, "");
const aliases: Record<string, ContactField> = {
  fullname: "fullName",
  name: "fullName",
  customername: "fullName",
  phone: "phone",
  phonenumber: "phone",
  mobile: "phone",
  mobilenumber: "phone",
  email: "email",
  address: "address",
  branchid: "branchId",
  assignedagentid: "assignedAgentId",
};

export function parseContactCsv(text: string): ContactCsv {
  if (new TextEncoder().encode(text).length > 1024 * 1024)
    throw new Error("Use a CSV file smaller than 1 MB.");
  const parsed = Papa.parse<string[]>(text, {
    header: false,
    skipEmptyLines: "greedy",
    dynamicTyping: false,
  });
  if (parsed.errors.length || parsed.data.length < 2)
    throw new Error(
      "Fix the CSV format and include a header plus at least one nonblank record. Nothing was sent.",
    );
  const [raw, ...records] = parsed.data;
  const headers = raw.map((value) => value.trim());
  if (
    !headers.length ||
    headers.length > 20 ||
    headers.some((value) => !value) ||
    new Set(headers.map(label)).size !== headers.length
  )
    throw new Error("Use at most 20 uniquely named, nonempty columns.");
  if (
    headers.some((value) =>
      /opening|balance|principal|interest|fee|loan|payment|collection|installment|schedule|disburs|arrears|overdue|settlement/.test(
        label(value),
      ),
    )
  )
    throw new Error(
      "Financial columns are not enabled. Keep opening balances, loans and payments for the separately approved financial migration.",
    );
  if (
    records.length > 200 ||
    records.some((record) => record.length !== headers.length)
  )
    throw new Error(
      "Use up to 200 records, with the same number of columns as the header. No invalid records are silently dropped.",
    );
  return { headers, records };
}
export const defaultContactMapping = (headers: string[]): ColumnMapping =>
  headers.map((header) => aliases[label(header)] ?? "");

export function mapContactRows(
  csv: ContactCsv,
  mapping: ColumnMapping,
  ignoredReviewed: boolean,
): ImportRow[] {
  const selected = mapping.filter(Boolean);
  if (
    mapping.length !== csv.headers.length ||
    selected.some((field) => !contactFields.includes(field as ContactField)) ||
    new Set(selected).size !== selected.length ||
    !selected.includes("fullName") ||
    !selected.includes("phone")
  )
    throw new Error(
      "Map name and phone once each. Every imported field must use a different source column.",
    );
  if (mapping.includes("") && !ignoredReviewed)
    throw new Error("Review and confirm the columns that will be ignored.");
  const rows = csv.records.map((record, index) => ({
    row: index + 2,
    values: Object.fromEntries(
      mapping.flatMap((field, column) =>
        field ? [[field, record[column]]] : [],
      ),
    ),
  }));
  if (new TextEncoder().encode(JSON.stringify(rows)).length > 79 * 1024)
    throw new Error(
      "Use a smaller batch: the mapped contact request must fit within 80 KB.",
    );
  return rows;
}

const receiptSchema = z.object({
  kind: z.literal("contacts"),
  batchId: z.string().uuid(),
  committedAt: z.string().datetime(),
  replayed: z.boolean(),
  totalRows: z.number().int().positive().max(200),
  successCount: z.number().int().nonnegative(),
  skippedCount: z.number().int().nonnegative(),
  results: z
    .array(
      z.object({
        row: z.number().int().positive(),
        customerId: z.string().uuid(),
        status: z.enum(["created", "existing", "duplicate"]),
      }),
    )
    .max(200),
});
export type ImportReceipt = z.infer<typeof receiptSchema>;
const previewSchema = z.object({
  kind: z.literal("contacts"),
  batchId: z.string().uuid(),
  fingerprint: z.string(),
  canCommit: z.boolean(),
  newCount: z.number().int().nonnegative(),
  skippedCount: z.number().int().nonnegative(),
  receipt: receiptSchema.optional(),
  rows: z
    .array(
      z.object({
        row: z.number().int().positive(),
        status: z.enum(["new", "existing", "duplicate", "invalid", "conflict"]),
        errors: z.array(z.string()),
        contact: z
          .object({
            fullName: z.string(),
            phone: z.string(),
            email: z.string().nullable(),
            address: z.string().nullable(),
            branchId: z.string().nullable(),
            assignedAgentId: z.string().nullable(),
          })
          .nullable(),
        duplicateOf: z.number().optional(),
      }),
    )
    .max(200),
});
export type ImportPreview = z.infer<typeof previewSchema>;
export function checkImportReceipt(
  value: unknown,
  rows: ImportRow[],
): ImportReceipt {
  const receipt = receiptSchema.parse(value);
  if (
    JSON.stringify(receipt.results.map((row) => row.row)) !==
      JSON.stringify(rows.map((row) => row.row)) ||
    receipt.totalRows !== rows.length ||
    receipt.successCount !==
      receipt.results.filter((row) => row.status === "created").length ||
    receipt.skippedCount !== receipt.totalRows - receipt.successCount
  )
    throw new Error(
      "The import result could not be verified. Keep this source and retry the same import.",
    );
  return receipt;
}
export function checkImportPreview(
  value: unknown,
  rows: ImportRow[],
): ImportPreview {
  const preview = previewSchema.parse(value);
  if (preview.receipt) {
    checkImportReceipt(preview.receipt, rows);
    if (preview.canCommit || preview.batchId !== preview.receipt.batchId)
      throw new Error("Invalid committed import result");
    return preview;
  }
  if (
    !/^[a-f0-9]{64}$/.test(preview.fingerprint) ||
    JSON.stringify(preview.rows.map((row) => row.row)) !==
      JSON.stringify(rows.map((row) => row.row)) ||
    preview.canCommit !==
      preview.rows.every(
        (row) =>
          !["invalid", "conflict"].includes(row.status) &&
          row.errors.length === 0 &&
          row.contact !== null,
      ) ||
    preview.newCount !==
      preview.rows.filter((row) => row.status === "new").length ||
    preview.skippedCount !==
      preview.rows.filter((row) =>
        ["existing", "duplicate"].includes(row.status),
      ).length
  )
    throw new Error(
      "Could not verify the preview. Request a fresh preview before importing.",
    );
  return preview;
}
