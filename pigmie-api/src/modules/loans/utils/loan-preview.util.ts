import { createHash } from 'node:crypto';
import { Prisma, LoanProduct } from '@prisma/client';
import {
  generateSchedule,
  GenerateScheduleParams,
} from './schedule-generator.util';

/** Preview, application estimates and final disbursement share this calculation. */
export function calculateLoanSchedule(params: GenerateScheduleParams) {
  const schedule = generateSchedule(params);
  const sum = (
    field: 'principalComponent' | 'interestComponent' | 'dueAmount',
  ) =>
    schedule.reduce(
      (total, row) => total.plus(row[field]),
      new Prisma.Decimal(0),
    );
  return {
    schedule,
    totals: {
      principal: sum('principalComponent').toFixed(2),
      interest: sum('interestComponent').toFixed(2),
      totalPayable: sum('dueAmount').toFixed(2),
      firstInstallment: new Prisma.Decimal(schedule[0].dueAmount).toFixed(2),
      lastInstallment: new Prisma.Decimal(
        schedule[schedule.length - 1].dueAmount,
      ).toFixed(2),
    },
  };
}

/** Public comparison fingerprint; financial terms always come from the database. */
export function loanPreviewFingerprint(
  organizationId: string,
  input: {
    customerId: string;
    loanProductId: string;
    principalAmount: number;
    tenure: number;
    estimatedStartDate: string;
  },
  product: LoanProduct,
  calculation: ReturnType<typeof calculateLoanSchedule>,
) {
  return createHash('sha256')
    .update(
      JSON.stringify({
        version: 1,
        organizationId,
        input: {
          customerId: input.customerId,
          loanProductId: input.loanProductId,
          principal: new Prisma.Decimal(input.principalAmount).toFixed(2),
          tenure: input.tenure,
          estimatedStartDate: input.estimatedStartDate,
        },
        product: {
          interestType: product.interestType,
          annualRate: product.interestRateAnnual.toString(),
          frequency: product.collectionFrequency,
          minAmount: product.minAmount.toFixed(2),
          maxAmount: product.maxAmount.toFixed(2),
          minTenure: product.minTenure,
          maxTenure: product.maxTenure,
          processingFee: product.processingFee.toFixed(2),
          lateFeeValue: product.lateFeeValue.toFixed(2),
          lateFeeType: product.lateFeeType,
          isActive: product.isActive,
        },
        calculation,
      }),
    )
    .digest('hex');
}
