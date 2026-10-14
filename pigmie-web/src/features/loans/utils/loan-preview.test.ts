import { describe, it, expect } from "vitest";
import { calculateLoanSchedule } from "../../../../../pigmie-api/src/modules/loans/utils/loan-preview.util";
import { indianBusinessDate, parseLoanPreview } from "./loan-preview";
const input = {
  customerId: "00000000-0000-4000-8000-000000000001",
  loanProductId: "00000000-0000-4000-8000-000000000002",
  principalAmount: 100.01,
  tenure: 3,
  estimatedStartDate: "2024-01-31",
};
const response = () => ({
  input: { ...input },
  product: {
    id: input.loanProductId,
    name: "Synthetic",
    interestType: "flat",
    interestRateAnnual: "0",
    collectionFrequency: "monthly",
  },
  dateBasis: "estimated_start_date",
  rounding: "INR_two_decimal_half_up",
  previewFingerprint: "a".repeat(64),
  ...calculateLoanSchedule({
    principal: input.principalAmount,
    annualRate: 0,
    tenure: input.tenure,
    startDate: input.estimatedStartDate,
    frequency: "monthly",
    interestType: "flat",
  }),
});
describe("Server loan preview contract", () => {
  it("accepts exact server cents and calendar dates without calculating independent terms", () => {
    const preview = parseLoanPreview(response(), input);
    expect(preview.totals.totalPayable).toBe("100.01");
    expect(preview.schedule.map((row) => row.dueDate)).toEqual([
      "2024-02-29",
      "2024-03-31",
      "2024-04-30",
    ]);
    expect(preview.schedule.map((row) => row.dueAmount)).toEqual([
      33.34, 33.34, 33.33,
    ]);
  });
  it.each([
    { principalAmount: 101 },
    { customerId: "00000000-0000-4000-8000-000000000003" },
    { loanProductId: "00000000-0000-4000-8000-000000000003" },
    { tenure: 4 },
    { estimatedStartDate: "2024-02-01" },
  ])("rejects a response for older inputs %j", (change) => {
    expect(() =>
      parseLoanPreview(response(), { ...input, ...change }),
    ).toThrow();
  });
  it("rejects plausible but inconsistent summary, amount and date data", () => {
    const badSummary = response();
    badSummary.totals.totalPayable = "100.00";
    const badAmount = response();
    badAmount.schedule[0].dueAmount = 33.35;
    const badDate = response();
    badDate.schedule[0].dueDate = "2024-02-30";
    const badOrder = response();
    badOrder.schedule[1].dueDate = badOrder.schedule[0].dueDate;
    const badCount = response();
    badCount.schedule.pop();
    for (const value of [
      badSummary,
      badAmount,
      badDate,
      badOrder,
      badCount,
      "<html>Unavailable</html>",
    ])
      expect(() => parseLoanPreview(value, input)).toThrow();
  });
  it("uses the Indian business date at midnight for estimates and disbursement defaults", () => {
    expect(indianBusinessDate(new Date("2026-01-01T18:29:59Z"))).toBe(
      "2026-01-01",
    );
    expect(indianBusinessDate(new Date("2026-01-01T18:30:00Z"))).toBe(
      "2026-01-02",
    );
  });
});
