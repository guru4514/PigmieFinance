import { z } from "zod";

const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const parsed = new Date(`${value}T00:00:00Z`);
    return (
      Number.isFinite(parsed.getTime()) &&
      parsed.toISOString().slice(0, 10) === value
    );
  }, "Choose a valid estimated start date");
const amount = z
  .number()
  .finite()
  .min(0)
  .max(9999999999.99)
  .refine(
    (value) => Number(value.toFixed(2)) === value,
    "Use up to two decimal places",
  );
const money = z
  .string()
  .regex(/^\d+\.\d{2}$/)
  .refine((value) => Number(value) <= 9999999999.99);
export const loanPreviewInputSchema = z.object({
  customerId: z.string().uuid("Select a customer"),
  loanProductId: z.string().uuid("Select a product"),
  principalAmount: amount.refine(
    (value) => value > 0,
    "Amount must be greater than zero",
  ),
  tenure: z.number().int().min(1).max(10000),
  estimatedStartDate: date,
});
export type LoanPreviewInput = z.infer<typeof loanPreviewInputSchema>;
export type CreateLoanInput = LoanPreviewInput & {
  previewFingerprint: string;
  notes?: string;
};
const schema = z.object({
  input: loanPreviewInputSchema,
  product: z.object({
    id: z.string().uuid(),
    name: z.string(),
    interestType: z.enum(["flat", "reducing_balance"]),
    interestRateAnnual: z.string().regex(/^\d+(?:\.\d{1,3})?$/),
    collectionFrequency: z.enum(["daily", "weekly", "biweekly", "monthly"]),
  }),
  dateBasis: z.literal("estimated_start_date"),
  rounding: z.literal("INR_two_decimal_half_up"),
  previewFingerprint: z.string().regex(/^[a-f0-9]{64}$/),
  totals: z.object({
    principal: money,
    interest: money,
    totalPayable: money,
    firstInstallment: money,
    lastInstallment: money,
  }),
  schedule: z
    .array(
      z.object({
        installmentNumber: z.number().int().positive(),
        dueDate: date,
        principalComponent: amount,
        interestComponent: amount,
        dueAmount: amount,
      }),
    )
    .min(1)
    .max(10000),
});
export type LoanPreview = z.infer<typeof schema>;
const cents = (value: number | string) => Math.round(Number(value) * 100);
export function matchesPreviewInput(
  preview: LoanPreview,
  input: LoanPreviewInput,
) {
  return (
    preview.input.customerId === input.customerId &&
    preview.input.loanProductId === input.loanProductId &&
    preview.input.principalAmount === input.principalAmount &&
    preview.input.tenure === input.tenure &&
    preview.input.estimatedStartDate === input.estimatedStartDate
  );
}

/** Reject malformed/stale summaries without computing a second repayment formula. */
export function parseLoanPreview(
  value: unknown,
  input: LoanPreviewInput,
): LoanPreview {
  const preview = schema.parse(value);
  const totals = { principal: 0, interest: 0, payable: 0 };
  let previousDate = input.estimatedStartDate;
  if (
    !matchesPreviewInput(preview, input) ||
    preview.product.id !== input.loanProductId ||
    preview.schedule.length !== input.tenure
  )
    throw new Error("The preview does not match the current application");
  for (const [index, row] of preview.schedule.entries()) {
    if (
      row.installmentNumber !== index + 1 ||
      row.dueDate <= previousDate ||
      cents(row.principalComponent) + cents(row.interestComponent) !==
        cents(row.dueAmount)
    )
      throw new Error("The preview schedule is inconsistent");
    previousDate = row.dueDate;
    totals.principal += cents(row.principalComponent);
    totals.interest += cents(row.interestComponent);
    totals.payable += cents(row.dueAmount);
  }
  if (
    totals.principal !== cents(input.principalAmount) ||
    totals.principal !== cents(preview.totals.principal) ||
    totals.interest !== cents(preview.totals.interest) ||
    totals.payable !== cents(preview.totals.totalPayable) ||
    cents(preview.totals.firstInstallment) !==
      cents(preview.schedule[0].dueAmount) ||
    cents(preview.totals.lastInstallment) !==
      cents(preview.schedule[preview.schedule.length - 1].dueAmount)
  )
    throw new Error("The preview totals are inconsistent");
  return preview;
}

export const indianBusinessDate = (now = new Date()) =>
  new Date(now.getTime() + 330 * 60000).toISOString().slice(0, 10);
