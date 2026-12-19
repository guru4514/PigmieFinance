import React, { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { Link, useParams, useNavigate } from "react-router-dom";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/shared/components/ui/card";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import { ArrowLeft, MapPin, Camera, AlertCircle, X } from "lucide-react";
import { useLoan, useRecordCollection } from "../hooks/use-collections";
import { useOnlineStatus } from "@/shared/hooks/use-online-status";
import { usePendingCollections } from "@/shared/hooks/use-pending-collections";
import {
  readCollectionPhoto,
  validateCollectionPhotoFile,
} from "@/shared/lib/collection-photo";
import type { CollectionInput } from "@/shared/lib/offline-queue";
import { toast } from "sonner";
import { businessDay } from "@/shared/lib/offline-workspace";
import {
  ReceiptModal,
  type ReceiptCollection,
} from "../components/receipt-modal";
import { useTranslation } from "react-i18next";
import { getNextLoanInstallment } from "@/features/loans/lib/loan-detail-contract";

const collectionSchema = z.object({
  amount: z.number().finite().positive().multipleOf(0.01),
  collectionMethod: z.enum(["cash", "cheque", "other"]),
  notes: z.string().optional(),
});

type RecordCollectionInput = z.infer<typeof collectionSchema>;

export function RecordCollectionPage() {
  const { t } = useTranslation();
  const { loanId } = useParams<{ loanId: string }>();
  const navigate = useNavigate();
  const [receipt, setReceipt] = useState<ReceiptCollection | null>(null);
  const { data: loanData, isLoading: loanLoading } = useLoan(loanId || "");
  const loan =
    loanData && !Array.isArray(loanData) && typeof loanData.id === "string"
      ? loanData
      : null;
  const { mutateAsync: recordCollection } = useRecordCollection(loanId);
  const { pendingCollections, queueError, queueLoading } =
    usePendingCollections();
  const hasPendingCollection = pendingCollections.some(
    (item) => item.loanId === loanId,
  );

  const nextInstallment = getNextLoanInstallment(loan?.schedule, {
    loanStatus: loan?.status,
  });
  const defaultDueAmount =
    nextInstallment?.remainingAmount ??
    (loan?.installmentAmount != null ? Number(loan.installmentAmount) : 0);

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors, isSubmitting, dirtyFields },
  } = useForm<RecordCollectionInput>({
    resolver: zodResolver(collectionSchema),
    defaultValues: { amount: 0, collectionMethod: "cash" },
  });

  const selectedMethod = watch("collectionMethod");
  const { isOnline } = useOnlineStatus();
  const [status, setStatus] = useState<
    "idle" | "success" | "pending" | "error"
  >("idle");
  const [location, setLocation] = useState<{
    latitude: number;
    longitude: number;
  } | null>(null);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const submitting = React.useRef(false);

  useEffect(() => {
    if (
      defaultDueAmount > 0 &&
      Number.isFinite(defaultDueAmount) &&
      !dirtyFields.amount
    ) {
      setValue("amount", defaultDueAmount, { shouldValidate: true });
    }
  }, [defaultDueAmount, dirtyFields.amount, setValue]);

  useEffect(() => {
    if (!isOnline && selectedMethod !== "cash") {
      setValue("collectionMethod", "cash", { shouldValidate: true });
    }
  }, [isOnline, selectedMethod, setValue]);

  const clearPhoto = () => {
    setPhotoFile(null);
    setPhotoUrl(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleCaptureLocation = () => {
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          setLocation({
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
          });
          toast.success(t("recordHelp.locationOk"));
        },
        () => toast.error(t("recordHelp.locationFailed")),
      );
    } else {
      toast.error(t("recordHelp.locationFailed"));
    }
  };

  const handleCapturePhoto = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      validateCollectionPhotoFile(file);
    } catch (error: unknown) {
      clearPhoto();
      toast.error(
        error instanceof Error
          ? error.message
          : "Collection photo must be a PNG, JPEG, or WebP image up to 10 MB.",
      );
      return;
    }

    setPhotoFile(file);
    const reader = new FileReader();
    reader.onloadend = () => {
      setPhotoUrl(typeof reader.result === "string" ? reader.result : null);
      toast.success(t("recordHelp.photoOk"));
    };
    reader.onerror = () => {
      clearPhoto();
      toast.error("Could not read the collection photo.");
    };
    reader.readAsDataURL(file);
  };

  const onSubmit = handleSubmit(async (data) => {
    if (
      !loanId ||
      hasPendingCollection ||
      queueError ||
      queueLoading ||
      submitting.current
    )
      return;
    submitting.current = true;
    setStatus("idle");
    try {
      const collection: CollectionInput = {
        clientGeneratedId: crypto.randomUUID(),
        loanId,
        amount: data.amount,
        collectionDate: businessDay(),
        collectedAt: new Date().toISOString(),
        collectionMethod: isOnline ? data.collectionMethod : "cash",
        notes: data.notes,
        ...(location
          ? { latitude: location.latitude, longitude: location.longitude }
          : {}),
        ...(photoFile
          ? { offlinePhotoBase64: await readCollectionPhoto(photoFile) }
          : {}),
      };
      const result = await recordCollection(collection);
      if (result.status === "recorded") {
        setStatus("success");
        toast.success(t("recordHelp.confirmed"));
      } else {
        setStatus("pending");
        toast.info(
          "Saved on this device. Pending sync — do not record this payment again.",
        );
      }
      const saved =
        result.status === "recorded" ? result.acknowledgement.collection : null;
      setReceipt({
        id: saved?.id ?? collection.clientGeneratedId,
        state: saved ? "confirmed" : "provisional",
        receiptNumber: saved?.receiptNumber ?? undefined,
        amount: saved?.amount ?? collection.amount,
        collectionDate: saved?.collectionDate ?? collection.collectionDate,
        collectionMethod:
          saved?.collectionMethod ?? collection.collectionMethod,
        loanId: loan?.loanCode || saved?.loanId || loanId,
        customerName:
          loan?.customer?.fullName || t("receipt.unknownCustomer"),
        customerPhone:
          loan?.customer?.phone || loan?.customer?.phoneNumber || undefined,
        outstandingBalance:
          loan?.outstandingBalance != null
            ? Number(loan.outstandingBalance)
            : undefined,
      });
    } catch (error: unknown) {
      setStatus("error");
      toast.error(
        error instanceof Error
          ? error.message
          : "Could not save the collection. Please retry.",
      );
    } finally {
      submitting.current = false;
    }
  });

  const backHref = loanId ? `/app/loans/${loanId}` : "/app/collections/today";

  return (
    <div className="container mx-auto px-4 py-6 md:py-8 max-w-md space-y-4 pb-24">
      <div>
        <Button variant="ghost" size="sm" asChild className="-ml-2 text-muted-foreground hover:text-foreground">
          <Link to={backHref}>
            <ArrowLeft className="h-4 w-4 mr-1.5" />
            Back to {loanId ? "Loan" : "Collections"}
          </Link>
        </Button>
      </div>

      <Card className="glassmorphism bg-card border-border text-foreground">
        <CardHeader className="space-y-3">
          <CardTitle className="text-2xl font-bold flex items-center justify-between gap-2">
            {t("recordCollection.title")}
            {!isOnline && (
              <span className="text-xs bg-amber-500/20 text-amber-700 dark:text-amber-400 px-2.5 py-1 rounded-full flex items-center gap-1 font-medium">
                <AlertCircle size={14} /> {t("recordCollection.offlineMode")}
              </span>
            )}
          </CardTitle>

          {loanLoading ? (
            <p className="text-xs text-muted-foreground">Loading loan summary...</p>
          ) : loan ? (
            <div className="rounded-lg border border-border bg-muted/60 p-3 text-sm space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-foreground truncate">
                  {loan.customer?.fullName || "Borrower"}
                </span>
                <span className="font-mono text-xs text-muted-foreground shrink-0">
                  {loan.loanCode || loan.id?.slice(0, 8) || loanId?.slice(0, 8) || ""}
                </span>
              </div>
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>
                  Due:{" "}
                  <strong className="text-foreground">
                    ₹
                    {defaultDueAmount.toLocaleString("en-IN", {
                      maximumFractionDigits: 2,
                    })}
                  </strong>
                </span>
                <span>
                  Balance:{" "}
                  <strong className="text-foreground">
                    ₹
                    {Number(loan.outstandingBalance ?? 0).toLocaleString(
                      "en-IN",
                      { maximumFractionDigits: 2 },
                    )}
                  </strong>
                </span>
              </div>
            </div>
          ) : null}
        </CardHeader>
        <CardContent>
          <p className="mb-4 text-sm text-muted-foreground">
            {t("recordHelp.optional")}
          </p>
          <form onSubmit={onSubmit} className="space-y-6">
            {(queueError || hasPendingCollection) && (
              <p
                role="alert"
                className="text-sm text-amber-700 dark:text-amber-400"
              >
                {queueError ||
                  "A collection for this loan is already saved on this device. Sync it from Today’s Collections before recording another payment."}
              </p>
            )}
            <div className="space-y-2">
              <Label htmlFor="amount">
                {t("recordCollection.amountLabel")}
              </Label>
              <Input
                id="amount"
                type="number"
                step="0.01"
                {...register("amount", { valueAsNumber: true })}
                className="text-lg bg-background/50 border-border focus:border-primary/50"
              />
              {errors.amount && (
                <p className="text-destructive text-sm">
                  {t("recordHelp.amountError")}
                </p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="collectionMethod">
                {t("recordCollection.method")}
              </Label>
              <Select
                value={selectedMethod}
                onValueChange={(val) =>
                  setValue(
                    "collectionMethod",
                    val as RecordCollectionInput["collectionMethod"],
                    { shouldValidate: true },
                  )
                }
              >
                <SelectTrigger
                  id="collectionMethod"
                  className="bg-background/50 border-border"
                >
                  <SelectValue
                    placeholder={t("recordCollection.selectMethod")}
                  />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="cash">
                    {t("recordCollection.cash")}
                  </SelectItem>
                  <SelectItem value="cheque" disabled={!isOnline}>
                    {t("recordCollection.cheque")}
                  </SelectItem>
                  <SelectItem value="other" disabled={!isOnline}>
                    {t("recordCollection.other")}
                  </SelectItem>
                </SelectContent>
              </Select>
              {!isOnline && (
                <p className="text-xs text-muted-foreground">
                  Offline collections are recorded as cash only.
                </p>
              )}
              {errors.collectionMethod && (
                <p className="text-destructive text-sm">
                  {errors.collectionMethod.message}
                </p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="notes">{t("recordCollection.notesLabel")}</Label>
              <Input
                id="notes"
                {...register("notes")}
                placeholder={t("recordCollection.notesPlaceholder")}
                className="bg-background/50 border-border"
              />
            </div>

            <div className="flex gap-2 pt-2 flex-col">
              <div className="flex gap-2">
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  capture="environment"
                  className="hidden"
                  ref={fileInputRef}
                  onChange={handleCapturePhoto}
                />
                <Button
                  type="button"
                  variant="outline"
                  className="flex-1 bg-muted border-border hover:bg-muted/80"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Camera className="w-4 h-4 mr-2" />
                  {photoUrl
                    ? t("recordCollection.photoCaptured")
                    : t("recordCollection.photo")}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="flex-1 bg-muted border-border hover:bg-muted/80"
                  onClick={handleCaptureLocation}
                >
                  <MapPin className="w-4 h-4 mr-2" />
                  {location
                    ? t("recordCollection.locationCaptured")
                    : t("recordCollection.location")}
                </Button>
              </div>
              {photoUrl && (
                <div className="flex items-center justify-between text-xs text-muted-foreground pt-1">
                  <span>{photoFile?.name || "Photo attached"}</span>
                  <button
                    type="button"
                    onClick={clearPhoto}
                    className="inline-flex items-center text-destructive hover:underline"
                  >
                    <X className="w-3.5 h-3.5 mr-0.5" /> Remove
                  </button>
                </div>
              )}
              {location && (
                <div className="text-xs text-muted-foreground text-center">
                  {t("recordCollection.coordinates")}:{" "}
                  {(location.latitude || 0).toFixed(6)},{" "}
                  {(location.longitude || 0).toFixed(6)}
                </div>
              )}
            </div>

            <Button
              type="submit"
              className="w-full font-semibold"
              disabled={
                !!receipt ||
                isSubmitting ||
                hasPendingCollection ||
                !!queueError ||
                queueLoading
              }
            >
              {isSubmitting
                ? t("collection.saving")
                : t("recordCollection.title")}
            </Button>

            {status === "success" && (
              <div className="p-3 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 rounded-md text-sm text-center">
                {t("recordCollection.successMsg")}{" "}
                {isOnline ? "" : t("recordCollection.syncMsg")}
              </div>
            )}
          </form>
          <ReceiptModal
            open={!!receipt}
            collection={receipt}
            onClose={() => navigate(`/app/loans/${loanId}`)}
          />
        </CardContent>
      </Card>
    </div>
  );
}
