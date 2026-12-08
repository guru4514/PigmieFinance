import { describe, expect, it } from 'vitest';
import {
  buildLoanProductUpdatePayload,
  createLoanProductSchema,
  formatProductTenureRange,
  loanProductListResponseSchema,
  loanProductSchema,
} from './loan-product-contract';

describe('loan product contracts and formatting', () => {
  it('parses API loan products using isActive boolean and Decimal strings', () => {
    const response = loanProductListResponseSchema.parse({
      data: [
        {
          id: '00000000-0000-4000-8000-000000000301',
          name: 'Daily Micro Loan',
          interestType: 'flat',
          interestRateAnnual: '12.500',
          collectionFrequency: 'daily',
          minAmount: '1000.00',
          maxAmount: '50000.00',
          minTenure: 30,
          maxTenure: 100,
          lateFeeType: 'flat',
          lateFeeValue: '0.00',
          processingFee: '0.00',
          isActive: true,
        },
      ],
      meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
    });

    expect(response.data[0]).toMatchObject({
      name: 'Daily Micro Loan',
      interestRateAnnual: 12.5,
      minAmount: 1000,
      maxAmount: 50000,
      isActive: true,
    });
  });

  it('rejects legacy status-only payloads and malformed responses', () => {
    expect(() =>
      loanProductSchema.parse({
        id: 'prod-1',
        name: 'Broken Product',
        interestType: 'flat',
        interestRateAnnual: 12,
        collectionFrequency: 'daily',
        minAmount: 1000,
        maxAmount: 5000,
        minTenure: 10,
        maxTenure: 30,
        status: 'active',
      }),
    ).toThrow();

    expect(() => loanProductListResponseSchema.parse('<html>')).toThrow();
    expect(() => loanProductListResponseSchema.parse({ data: [{ id: 'x' }] })).toThrow();
  });

  it('builds strict UpdateLoanProductDto payloads with { name, isActive } only', () => {
    expect(
      buildLoanProductUpdatePayload({ name: '  Daily Gold  ', isActive: false }),
    ).toEqual({
      name: 'Daily Gold',
      isActive: false,
    });

    expect(() =>
      buildLoanProductUpdatePayload({
        name: 'Valid',
        isActive: true,
        status: 'active',
      } as unknown as { name: string; isActive: boolean }),
    ).toThrow();

    expect(() =>
      buildLoanProductUpdatePayload({ name: '   ', isActive: true }),
    ).toThrow();
  });

  it('validates biweekly frequency, decimal rates, integer tenure bounds, and min <= max invariants', () => {
    expect(
      createLoanProductSchema.parse({
        name: 'Biweekly Working Capital',
        interestType: 'reducing_balance',
        interestRateAnnual: 14.75,
        collectionFrequency: 'biweekly',
        minAmount: 5000,
        maxAmount: 25000,
        minTenure: 6,
        maxTenure: 24,
        processingFee: 0,
      }).collectionFrequency,
    ).toBe('biweekly');

    expect(
      createLoanProductSchema.safeParse({
        name: 'Bad Tenure Decimal',
        interestType: 'flat',
        interestRateAnnual: 12.25,
        collectionFrequency: 'biweekly',
        minAmount: 1000,
        maxAmount: 5000,
        minTenure: 1.5,
        maxTenure: 10,
      }).success,
    ).toBe(false);

    const invertedTenure = createLoanProductSchema.safeParse({
      name: 'Inverted Tenure',
      interestType: 'flat',
      interestRateAnnual: 12.25,
      collectionFrequency: 'monthly',
      minAmount: 1000,
      maxAmount: 5000,
      minTenure: 12,
      maxTenure: 6,
    });
    expect(invertedTenure.success).toBe(false);
    if (!invertedTenure.success) {
      expect(invertedTenure.error.issues[0]?.path).toEqual(['maxTenure']);
    }

    const invertedAmount = createLoanProductSchema.safeParse({
      name: 'Inverted Amount',
      interestType: 'flat',
      interestRateAnnual: 12,
      collectionFrequency: 'daily',
      minAmount: 10000,
      maxAmount: 5000,
      minTenure: 10,
      maxTenure: 30,
    });
    expect(invertedAmount.success).toBe(false);
    if (!invertedAmount.success) {
      expect(invertedAmount.error.issues[0]?.path).toEqual(['maxAmount']);
    }

    expect(
      createLoanProductSchema.safeParse({
        name: 'Zero Rate Rejected',
        interestType: 'flat',
        interestRateAnnual: 0,
        collectionFrequency: 'daily',
        minAmount: 1000,
        maxAmount: 5000,
        minTenure: 10,
        maxTenure: 30,
      }).success,
    ).toBe(false);
    expect(
      createLoanProductSchema.safeParse({
        name: 'Precision Rejected',
        interestType: 'flat',
        interestRateAnnual: 12.1234,
        collectionFrequency: 'daily',
        minAmount: 1000.123,
        maxAmount: 5000,
        minTenure: 10,
        maxTenure: 30,
      }).success,
    ).toBe(false);
  });

  it('formats tenure limits with frequency-accurate units', () => {
    expect(formatProductTenureRange(30, 100, 'daily')).toBe('30–100 days');
    expect(formatProductTenureRange(1, 1, 'daily')).toBe('1 day');
    expect(formatProductTenureRange(4, 52, 'weekly')).toBe('4–52 weeks');
    expect(formatProductTenureRange(12, 12, 'weekly')).toBe('12 weeks');
    expect(formatProductTenureRange(3, 24, 'monthly')).toBe('3–24 months');
    expect(formatProductTenureRange(1, 1, 'monthly')).toBe('1 month');
    expect(formatProductTenureRange(2, 12, 'biweekly')).toBe(
      '2–12 biweekly installments',
    );
  });
});
