export interface ReceiptCollection {
  id: string;
  amount: number;
  collectionDate: string;
  collectionMethod: string;
  customerName: string;
  customerPhone?: string;
  loanId: string;
  outstandingBalance?: number;
  receiptNumber?: string;
  state?: "provisional" | "confirmed" | "reversed";
}

export function receiptReference(collection: ReceiptCollection) {
  return collection.state === "provisional"
    ? collection.id
    : collection.receiptNumber || collection.id;
}

export function receiptDate(value: string, language: string) {
  const date = new Date(
    /^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00+05:30` : value,
  );
  return Number.isFinite(date.getTime())
    ? new Intl.DateTimeFormat(language === "hi" ? "hi-IN" : "en-IN", {
        timeZone: "Asia/Kolkata",
        day: "numeric",
        month: "short",
        year: "numeric",
      }).format(date)
    : value;
}

export function receiptMoney(amount: number, language: string) {
  return Number.isFinite(amount)
    ? new Intl.NumberFormat(language === "hi" ? "hi-IN" : "en-IN", {
        style: "currency",
        currency: "INR",
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }).format(amount)
    : "—";
}
