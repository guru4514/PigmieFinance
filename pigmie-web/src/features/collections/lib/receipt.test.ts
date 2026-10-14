import { describe, expect, it } from "vitest";
import {
  receiptDate,
  receiptMoney,
  receiptReference,
  type ReceiptCollection,
} from "./receipt";
const payment: ReceiptCollection = {
  id: "12345678-0000-4000-8000-000000000001",
  loanId: "12345678-0000-4000-8000-000000000002",
  amount: 100.05,
  collectionDate: "2026-10-14",
  collectionMethod: "cash",
  customerName: "Synthetic",
};
describe("Truthful payment acknowledgement", () => {
  it("keeps the full unique server reference when no official number exists", () => {
    expect(receiptReference(payment)).toBe(payment.id);
    expect(receiptReference({ ...payment, id: payment.loanId })).not.toBe(
      receiptReference(payment),
    );
  });
  it("keeps the original local reference for provisional work", () => {
    expect(
      receiptReference({
        ...payment,
        state: "provisional",
        receiptNumber: "unexpected-server-number",
      }),
    ).toBe(payment.id);
  });
  it("uses official server receipt numbers only for confirmed work", () => {
    expect(receiptReference({ ...payment, receiptNumber: "SERVER-1" })).toBe(
      "SERVER-1",
    );
  });
  it("formats dates in the Indian business timezone", () => {
    expect(receiptDate("2026-10-13T20:00:00Z", "en")).toBe(
      receiptDate("2026-10-14", "en"),
    );
    expect(receiptDate("2026-10-13T18:29:59Z", "en")).not.toBe(
      receiptDate("2026-10-14", "en"),
    );
  });
  it("does not invent zero when amount is unavailable", () => {
    expect(receiptMoney(NaN, "en")).toBe("—");
    expect(receiptMoney(100.05, "en")).toContain("100.05");
  });
});
