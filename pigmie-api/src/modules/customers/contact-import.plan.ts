import { createHash } from 'node:crypto';
import { z } from 'zod';
import { ContactImportRowDto } from './dto/contact-import.dto';

const contactSchema = z
  .object({
    fullName: z
      .string()
      .trim()
      .min(1)
      .max(150)
      .refine((value) => !value.includes('\0')),
    phone: z
      .string()
      .trim()
      .regex(/^\+?\d{7,15}$/),
    email: z
      .string()
      .trim()
      .email()
      .max(254)
      .transform((value) => value.toLowerCase())
      .optional(),
    address: z
      .string()
      .trim()
      .max(500)
      .refine((value) => !value.includes('\0'))
      .optional(),
    branchId: z
      .string()
      .uuid()
      .transform((value) => value.toLowerCase())
      .optional(),
    assignedAgentId: z
      .string()
      .uuid()
      .transform((value) => value.toLowerCase())
      .optional(),
  })
  .strict();
export type ImportContact = {
  fullName: string;
  phone: string;
  email: string | null;
  address: string | null;
  branchId: string | null;
  assignedAgentId: string | null;
};
export type NormalizedContactRow = {
  row: number;
  contact: ImportContact | null;
  errors: string[];
};
export type PlannedContactRow = NormalizedContactRow & {
  status: 'new' | 'existing' | 'duplicate' | 'invalid' | 'conflict';
  customerId?: string;
  duplicateOf?: number;
};
export const importDigest = (value: unknown) =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex');

export function normalizeContactRows(
  rows: ContactImportRowDto[],
): NormalizedContactRow[] {
  const repeated = new Set(
    rows
      .filter(
        (row, index) =>
          rows.findIndex((other) => other.row === row.row) !== index,
      )
      .map((row) => row.row),
  );
  return rows.map(({ row, values }) => {
    const prepared = Object.fromEntries(
      Object.entries(values).filter(
        ([key, value]) =>
          !(
            ['email', 'address', 'branchId', 'assignedAgentId'].includes(key) &&
            (value === null ||
              (typeof value === 'string' && value.trim() === ''))
          ),
      ),
    );
    const parsed = contactSchema.safeParse(prepared);
    const errors = parsed.success
      ? []
      : [
          ...new Set(
            parsed.error.issues.map((issue) =>
              issue.code === 'unrecognized_keys'
                ? 'Unsupported fields. Contact imports cannot include financial balances, loans, payments or identity documents.'
                : `Invalid ${['fullName', 'phone', 'email', 'address', 'branchId', 'assignedAgentId'].includes(String(issue.path[0])) ? String(issue.path[0]) : 'contact field'}.`,
            ),
          ),
        ];
    if (repeated.has(row)) errors.push('Row numbers must be unique.');
    const contact = parsed.success
      ? {
          fullName: parsed.data.fullName,
          phone: parsed.data.phone,
          email: parsed.data.email ?? null,
          address: parsed.data.address ?? null,
          branchId: parsed.data.branchId ?? null,
          assignedAgentId: parsed.data.assignedAgentId ?? null,
        }
      : null;
    return { row, contact, errors };
  });
}

/** Standard namespace-based UUID v5; stable source/actor identity needs no browser PII storage. */
export function contactBatchId(
  organizationId: string,
  actorId: string,
  requestHash: string,
) {
  const namespace = Buffer.from('6ba7b8109dad11d180b400c04fd430c8', 'hex');
  const bytes = createHash('sha1')
    .update(namespace)
    .update(
      `pigmie-contact-import-v1:${organizationId}:${actorId}:${requestHash}`,
    )
    .digest()
    .subarray(0, 16);
  bytes[6] = (bytes[6] & 15) | 0x50;
  bytes[8] = (bytes[8] & 63) | 0x80;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function sameContact(left: ImportContact, right: ImportContact) {
  return (
    left.fullName === right.fullName &&
    left.phone === right.phone &&
    left.email === (right.email?.trim().toLowerCase() || null) &&
    left.address === (right.address?.trim() || null) &&
    left.branchId === right.branchId &&
    left.assignedAgentId === right.assignedAgentId
  );
}
