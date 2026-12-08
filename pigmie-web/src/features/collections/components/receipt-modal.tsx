import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/shared/components/ui/dialog";
import { Button } from "@/shared/components/ui/button";
import { MessageCircle, Printer } from "lucide-react";
import { useTranslation } from "react-i18next";
import { openWhatsApp } from "@/shared/lib/whatsapp";
import {
  receiptDate,
  receiptMoney,
  receiptReference,
  type ReceiptCollection,
} from "../lib/receipt";
export type { ReceiptCollection } from "../lib/receipt";

export type ReceiptModalCollection = ReceiptCollection & {
  loanCode?: string | null;
};

export interface ReceiptModalProps {
  open: boolean;
  onClose: () => void;
  collection: ReceiptModalCollection | null;
}

export function ReceiptModal({ open, onClose, collection }: ReceiptModalProps) {
  const { t, i18n } = useTranslation();
  if (!collection) return null;
  const provisional = collection.state === "provisional";
  const title = t(
    provisional
      ? "receipt.provisionalTitle"
      : collection.state === "reversed"
        ? "receipt.reversedTitle"
        : "receipt.confirmedTitle",
  );
  const explanation = t(
    provisional
      ? "receipt.provisionalHelp"
      : collection.state === "reversed"
        ? "receipt.reversedHelp"
        : "receipt.confirmedHelp",
  );
  const loanDisplay =
    collection.loanCode && collection.loanCode !== collection.loanId
      ? `${collection.loanCode} (${collection.loanId})`
      : collection.loanId;
  const rows = [
    [t("receipt.date"), receiptDate(collection.collectionDate, i18n.language)],
    [
      t(
        provisional
          ? "receipt.localReference"
          : collection.receiptNumber
            ? "receipt.receiptNumber"
            : "receipt.paymentReference",
      ),
      receiptReference(collection),
    ],
    [t("receipt.customer"), collection.customerName],
    ...(collection.customerPhone
      ? [[t("receipt.phone"), collection.customerPhone]]
      : []),
    [t("receipt.loan"), loanDisplay],
    [t("receipt.amount"), receiptMoney(collection.amount, i18n.language)],
    [
      t("receipt.method"),
      t(`recordCollection.${collection.collectionMethod}`, {
        defaultValue: collection.collectionMethod,
      }),
    ],
  ];
  const share = () => {
    if (provisional || collection.state === "reversed") return;
    const message = [
      title,
      explanation,
      ...rows.map(([label, value]) => `${label}: ${value}`),
    ].join("\n");
    if (collection.customerPhone)
      openWhatsApp(collection.customerPhone, message);
    else
      window.open(
        `https://wa.me/?text=${encodeURIComponent(message)}`,
        "_blank",
        "noopener,noreferrer",
      );
  };
  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!value) onClose();
      }}
    >
      <DialogContent className="sm:max-w-md max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{explanation}</DialogDescription>
        </DialogHeader>
        <style>{`@media print { body * { visibility: hidden !important; } #printable-receipt, #printable-receipt * { visibility: visible !important; } #printable-receipt { position: fixed; inset: 0 auto auto 0; width: 100%; padding: 20px; color: black !important; background: white !important; } #printable-receipt * { color: black !important; } }`}</style>
        <section
          id="printable-receipt"
          className="border-2 border-dashed rounded-lg p-4 space-y-4"
          aria-label={title}
        >
          <h3 className="hidden print:block font-bold text-lg">{title}</h3>
          <p className="hidden print:block font-semibold">{explanation}</p>
          <dl className="space-y-3">
            {rows.map(([label, value]) => (
              <div key={label}>
                <dt className="text-sm text-muted-foreground">{label}</dt>
                <dd className="font-medium break-words">{value}</dd>
              </div>
            ))}
          </dl>
          {!provisional && <p className="text-sm text-muted-foreground">{t("receipt.balanceHelp")}</p>}
        </section>
        <DialogFooter className="flex-wrap gap-2">
          <Button
            disabled={provisional || collection.state === "reversed"}
            onClick={share}
          >
            <MessageCircle className="h-4 w-4 mr-2" />
            {t("receipt.share")}
          </Button>
          <Button variant="outline" onClick={() => window.print()}>
            <Printer className="h-4 w-4 mr-2" />
            {t("receipt.print")}
          </Button>
          <Button variant="ghost" onClick={onClose}>
            {t("receipt.close")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
