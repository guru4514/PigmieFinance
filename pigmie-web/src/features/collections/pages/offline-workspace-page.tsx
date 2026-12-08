import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useAuth } from "@/shared/hooks/use-auth";
import {
  prepareOfflineWorkspace,
  readOfflineWorkspace,
  recordOfflineCollection,
  WORKSPACE_CHANGED_EVENT,
  type OfflineSnapshot,
} from "@/shared/lib/offline-workspace";
import {
  getAccountPendingSummaries,
  getPendingCollections,
  processSyncQueue,
  QUEUE_CHANGED_EVENT,
  type PendingCollection,
} from "@/shared/lib/offline-queue";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import {
  ReceiptModal,
  type ReceiptModalCollection,
} from "../components/receipt-modal";
import { useTranslation } from "react-i18next";

type SnapshotLoan = OfflineSnapshot["loans"][number];

function OfflineLoanPaymentForm({
  loan,
  snapshotDate,
  pending,
  busy,
  online,
  onSave,
  onViewReceipt,
}: {
  loan: SnapshotLoan;
  snapshotDate: string;
  pending: PendingCollection[];
  busy: boolean;
  online: boolean;
  onSave: (loan: SnapshotLoan, amount: number) => Promise<void>;
  onViewReceipt: (item: PendingCollection, loan: SnapshotLoan) => void;
}) {
  const { t } = useTranslation();
  const [amountInput, setAmountInput] = useState<string>(String(loan.amountDue));

  useEffect(() => {
    setAmountInput(String(loan.amountDue));
  }, [loan.amountDue, snapshotDate]);

  const loanPending = pending.filter((item) => item.loanId === loan.loanId);

  return (
    <form
      className="space-y-2 rounded border p-4"
      onSubmit={(event) => {
        event.preventDefault();
        const amount = Number(amountInput);
        void onSave(loan, amount);
      }}
    >
      <p>
        {loan.customerName} · {loan.loanCode} · estimated due ₹
        {loan.amountDue}
      </p>
      <Input
        aria-label={`Amount for ${loan.loanCode}`}
        name="amount"
        type="number"
        min="0.01"
        step="0.01"
        value={amountInput}
        onChange={(event) => setAmountInput(event.target.value)}
        required
      />
      <Button
        disabled={
          busy ||
          online ||
          loanPending.length > 0
        }
      >
        Save provisional cash payment
      </Button>
      {loanPending.map((item) => (
        <Button
          key={item.clientGeneratedId}
          type="button"
          variant="outline"
          onClick={() => onViewReceipt(item, loan)}
        >
          {t("recordHelp.savedReceipt")}
        </Button>
      ))}
    </form>
  );
}

export function OfflineWorkspacePage() {
  const queryClient = useQueryClient();
  const [receipt, setReceipt] = useState<{
    account: string;
    value: ReceiptModalCollection;
  }>();
  const { session, isMfaVerified } = useAuth();
  const [state, setState] = useState<{
    account: string;
    snapshot: OfflineSnapshot | null;
    pending: PendingCollection[];
  }>();
  const [summaries, setSummaries] = useState<{
    account: string;
    rows: Awaited<ReturnType<typeof getAccountPendingSummaries>>;
  }>();
  const [error, setError] = useState("");
  const [storageError, setStorageError] = useState("");
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const [online, setOnline] = useState(navigator.onLine);
  const [persistence, setPersistence] = useState(
    "Device storage retention is not guaranteed. Do not clear site data with pending work.",
  );
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let active = true;
    let refreshVersion = 0;
    const refresh = async () => {
      const version = ++refreshVersion;
      setOnline(navigator.onLine);
      try {
        const snapshot = await readOfflineWorkspace(session);
        const rows =
          session &&
          isMfaVerified &&
          (session.expires_at ?? 0) * 1000 > Date.now()
            ? await getAccountPendingSummaries(session.user.id)
            : [];
        const pending = snapshot
          ? await getPendingCollections(snapshot.owner)
          : [];
        if (active && version === refreshVersion) {
          setState({ account: session?.user.id ?? "", snapshot, pending });
          setSummaries({ account: session?.user.id ?? "", rows });
          setStorageError("");
        }
      } catch {
        if (active && version === refreshVersion) {
          setState(undefined);
          setSummaries(undefined);
          setStorageError(
            "Device storage is unavailable. Do not clear browser data. New recording is blocked; reconnect in the original profile for recovery.",
          );
        }
      }
    };
    void refresh();
    const events = [
      "online",
      "offline",
      "focus",
      QUEUE_CHANGED_EVENT,
      WORKSPACE_CHANGED_EVENT,
    ];
    events.forEach((event) => window.addEventListener(event, refresh));
    const channels =
      typeof BroadcastChannel !== "undefined"
        ? [QUEUE_CHANGED_EVENT, WORKSPACE_CHANGED_EVENT].map(
            (name) => new BroadcastChannel(name),
          )
        : [];
    channels.forEach((channel) => {
      channel.onmessage = refresh;
    });
    const timer = setInterval(refresh, 15_000);
    return () => {
      active = false;
      clearInterval(timer);
      channels.forEach((channel) => channel.close());
      events.forEach((event) => window.removeEventListener(event, refresh));
    };
  }, [session, isMfaVerified, revision]);

  const current = state?.account === session?.user.id ? state : undefined;

  const run = async (action: () => Promise<unknown>) => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Operation failed. Saved payments remain on this device.",
      );
      if (
        reason instanceof DOMException &&
        [
          "QuotaExceededError",
          "InvalidStateError",
          "UnknownError",
          "NotReadableError",
          "SecurityError",
        ].includes(reason.name)
      ) {
        // Remove preparation after a write failure; never discard the separate outbox.
        const { invalidateOfflineWorkspace } =
          await import("@/shared/lib/offline-workspace-storage");
        if (session)
          await invalidateOfflineWorkspace(session.user.id).catch(
            () => undefined,
          );
        setState(undefined);
      }
    } finally {
      running.current = false;
      setBusy(false);
      setRevision((value) => value + 1);
    }
  };

  const handleManualSync = () => {
    if (!current?.snapshot) return;
    const owner = current.snapshot.owner;
    void run(async () => {
      const result = await processSyncQueue(owner);
      if (
        result.synced > 0 ||
        Object.keys(result.acknowledged).length > 0
      ) {
        await queryClient.invalidateQueries({ queryKey: ["collections"] });
        await queryClient.invalidateQueries({ queryKey: ["loans"] });
        await queryClient.invalidateQueries({ queryKey: ["reports"] });
        toast.success(
          result.synced > 0
            ? `Synced ${result.synced} collection(s)`
            : "Payment confirmed. Photo delivery still needs retry.",
        );
      } else {
        toast.info(
          "No collections synced. Saved entries remain on this device; check the messages below.",
        );
      }
    });
  };

  const handleSaveOffline = async (loan: SnapshotLoan, amount: number) => {
    if (!current?.snapshot || !session) return;
    const snapshotDate = current.snapshot.date;
    await run(async () => {
      const payment = {
        clientGeneratedId: crypto.randomUUID(),
        loanId: loan.loanId,
        amount,
        collectionDate: snapshotDate,
        collectedAt: new Date().toISOString(),
        collectionMethod: "cash" as const,
      };
      await recordOfflineCollection(payment);
      setReceipt({
        account: session.user.id,
        value: {
          id: payment.clientGeneratedId,
          state: "provisional",
          amount: payment.amount,
          collectionDate: payment.collectionDate,
          collectionMethod: "cash",
          customerName: loan.customerName,
          loanId: loan.loanId,
          loanCode: loan.loanCode,
        },
      });
    });
  };

  const openSavedReceipt = (item: PendingCollection, loan: SnapshotLoan) => {
    if (!session) return;
    setReceipt({
      account: session.user.id,
      value: {
        id:
          item.paymentAcknowledgement?.collection.id ??
          item.clientGeneratedId,
        state: item.paymentAcknowledgement ? "confirmed" : "provisional",
        receiptNumber:
          item.paymentAcknowledgement?.collection.receiptNumber ?? undefined,
        amount: item.amount,
        collectionDate: item.collectionDate,
        collectionMethod: item.collectionMethod,
        customerName: loan.customerName,
        loanId: loan.loanId,
        loanCode: loan.loanCode,
      },
    });
  };

  return (
    <main className="mx-auto max-w-2xl space-y-4 p-6">
      <h1 className="text-2xl font-semibold">Offline assigned collections</h1>
      <p role="status">
        {online
          ? "Connected: record payments in the connected workspace. Prepared offline capture becomes available when disconnected."
          : "Offline: each saved payment is provisional until the server confirms it."}
      </p>
      <Link className="text-primary underline" to="/app/collections/today">
        Connected workspace and account recovery
      </Link>
      <p>
        Prepare online after MFA in this browser profile. The installed app
        shell and saved assigned data are needed for a cold start. This
        workspace saves provisional payments on this device. Reconnect to verify
        your session, permissions and current loan assignment before
        confirmation.
      </p>
      <Button
        disabled={busy || !online || !session || !isMfaVerified}
        onClick={() =>
          void run(async () => {
            await prepareOfflineWorkspace();
            const retained = await navigator.storage
              ?.persist?.()
              .catch(() => false);
            setPersistence(
              retained
                ? "Browser persistence granted. Device loss or cleared site data can still destroy unsynced work."
                : "Browser persistence not granted. Device storage may be evicted; sync promptly and keep the agreed independent cash record.",
            );
          })
        }
      >
        Prepare assigned data
      </Button>
      {session && !isMfaVerified && (
        <p role="status" className="text-sm text-amber-700 dark:text-amber-400">
          Complete authenticator verification before preparing offline data.
        </p>
      )}
      <p role="status">
        {current?.snapshot
          ? `Prepared ${current.snapshot.loans.length} loans at ${new Date(current.snapshot.preparedAt).toLocaleString()}. Offline access ends ${new Date(current.snapshot.expiresAt).toLocaleString()}.`
          : "Not ready for offline recording. Connect with the same agent account and prepare again. Pending payments are preserved."}
      </p>
      <p>{persistence}</p>
      {(error || storageError) && (
        <p role="alert" className="text-destructive">
          {error || storageError}
        </p>
      )}
      {summaries?.account === session?.user.id &&
        summaries?.rows.map((item) => (
          <p
            role={item.lastError ? "alert" : "status"}
            key={item.clientGeneratedId}
          >
            {item.paymentConfirmed
              ? "Payment confirmed; evidence pending"
              : "Provisional payment"}{" "}
            ₹{item.amount} · {item.clientGeneratedId} ·{" "}
            {item.lastError || "Saved on this device. Do not collect again."}
            {item.lastError &&
              " Reconnect and retry the original payment. For changed access or assignment, ask your administrator to reconcile it; do not delete or re-enter it."}
          </p>
        ))}
      {current?.snapshot && (
        <>
          <p>
            Names and amounts are a snapshot for {current.snapshot.date};
            balances and assignments may have changed. Offline revocation cannot
            be detected until reconnection.
          </p>
          <Button
            disabled={busy || !online}
            onClick={handleManualSync}
          >
            Synchronize saved work
          </Button>
          {current.snapshot.loans.map((loan) => (
            <OfflineLoanPaymentForm
              key={`${loan.loanId}-${current.snapshot!.preparedAt}`}
              loan={loan}
              snapshotDate={current.snapshot!.date}
              pending={current.pending}
              busy={busy}
              online={online}
              onSave={handleSaveOffline}
              onViewReceipt={openSavedReceipt}
            />
          ))}
        </>
      )}
      <ReceiptModal
        open={
          !!current?.snapshot &&
          !!receipt &&
          receipt.account === session?.user.id
        }
        collection={
          current?.snapshot && receipt && receipt.account === session?.user.id
            ? receipt.value
            : null
        }
        onClose={() => setReceipt(undefined)}
      />
    </main>
  );
}
