import Decimal from 'decimal.js';
import { z } from 'zod';

const decimalValueSchema = z
  .union([z.number(), z.string()])
  .transform((value, ctx) => {
    const raw = typeof value === 'number' ? String(value) : value.trim();
    if (!raw) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Expected numeric decimal value',
      });
      return z.NEVER;
    }
    try {
      const parsed = new Decimal(raw);
      if (!parsed.isFinite()) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Decimal value must be finite',
        });
        return z.NEVER;
      }
      return parsed.toNumber();
    } catch {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Invalid decimal value',
      });
      return z.NEVER;
    }
  });

export const interestTypeSchema = z.enum(['flat', 'reducing_balance']);
export type LoanProductInterestType = z.infer<typeof interestTypeSchema>;

export const collectionFrequencySchema = z.enum([
  'daily',
  'weekly',
  'biweekly',
  'monthly',
]);
export type LoanProductFrequency = z.infer<typeof collectionFrequencySchema>;

export const lateFeeTypeSchema = z.enum(['flat', 'percentage']);
export type LoanProductLateFeeType = z.infer<typeof lateFeeTypeSchema>;

export const loanProductSchema = z.object({
  id: z.string().min(1),
  organizationId: z.string().min(1).optional(),
  name: z.string().min(1),
  interestType: interestTypeSchema,
  interestRateAnnual: decimalValueSchema,
  collectionFrequency: collectionFrequencySchema,
  minAmount: decimalValueSchema,
  maxAmount: decimalValueSchema,
  minTenure: z.number().int().positive(),
  maxTenure: z.number().int().positive(),
  lateFeeType: lateFeeTypeSchema.optional(),
  lateFeeValue: decimalValueSchema.optional(),
  processingFee: decimalValueSchema.optional(),
  isActive: z.boolean(),
  createdAt: z.string().optional(),
  updatedAt: z.string().optional(),
});
export type LoanProduct = z.infer<typeof loanProductSchema>;

export const loanProductListResponseSchema = z.object({
  data: z.array(loanProductSchema),
  meta: z
    .object({
      page: z.number().int().positive(),
      limit: z.number().int().positive(),
      total: z.number().int().nonnegative(),
      totalPages: z.number().int().nonnegative(),
    })
    .optional(),
});
export type LoanProductListResponse = z.infer<
  typeof loanProductListResponseSchema
>;

export const loanProductUpdatePayloadSchema = z
  .object({
    name: z.string().trim().min(1, 'Product name is required'),
    isActive: z.boolean(),
  })
  .strict();
export type LoanProductUpdatePayload = z.infer<
  typeof loanProductUpdatePayloadSchema
>;

/**
 * Validates and builds the strict UpdateLoanProductDto payload accepted by
 * PATCH /loan-products/:id.
 */
export function buildLoanProductUpdatePayload(input: {
  name: string;
  isActive: boolean;
}): LoanProductUpdatePayload {
  return loanProductUpdatePayloadSchema.parse(input);
}

const TENURE_UNIT_BY_FREQUENCY: Record<
  LoanProductFrequency,
  { singular: string; plural: string }
> = {
  daily: { singular: 'day', plural: 'days' },
  weekly: { singular: 'week', plural: 'weeks' },
  biweekly: { singular: 'biweekly installment', plural: 'biweekly installments' },
  monthly: { singular: 'month', plural: 'months' },
};

/**
 * Formats tenure limits using units derived from collectionFrequency.
 */
export function formatProductTenureRange(
  minTenure: number,
  maxTenure: number,
  collectionFrequency: LoanProductFrequency,
): string {
  const units = TENURE_UNIT_BY_FREQUENCY[collectionFrequency];
  if (minTenure === maxTenure) {
    return `${minTenure} ${minTenure === 1 ? units.singular : units.plural}`;
  }
  return `${minTenure}–${maxTenure} ${units.plural}`;
}

export function formatProductCurrency(amount: number): string {
  if (!Number.isFinite(amount)) return '—';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

export function formatInterestType(
  interestType: LoanProductInterestType,
): string {
  return interestType === 'flat' ? 'Flat Rate' : 'Reducing Balance';
}

export function formatCollectionFrequency(
  frequency: LoanProductFrequency,
): string {
  switch (frequency) {
    case 'daily':
      return 'Daily';
    case 'weekly':
      return 'Weekly';
    case 'biweekly':
      return 'Biweekly';
    case 'monthly':
      return 'Monthly';
  }
}
