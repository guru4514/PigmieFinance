import React, { useEffect, useId, useMemo, useState } from "react";
import { OfflineReadiness } from "../components/offline-readiness";
import {
  processSyncQueue,
  type CollectionInput,
} from "@/shared/lib/offline-queue";
import { usePendingCollections } from "@/shared/hooks/use-pending-collections";
import {
  readCollectionPhoto,
  validateCollectionPhotoFile,
} from "@/shared/lib/collection-photo";
import { useQueryClient } from "@tanstack/react-query";
import {
  useCollectionsToday,
  useRecordCollection,
} from "../hooks/use-collections";
import { Card, CardContent } from "@/shared/components/ui/card";
import { Badge } from "@/shared/components/ui/badge";
import {
  MapPin,
  Phone,
  User,
  IndianRupee,
  ListX,
  MessageCircle,
  Check,
  Search,
  Calendar,
  ChevronDown,
  ChevronUp,
  Camera,
  X,
} from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { EmptyState } from "@/shared/components/ui/empty-state";
import { useAuth } from "@/shared/hooks/use-auth";
import {
  openWhatsApp,
  generateReminderMessage,
  computeLoanDaysOverdue,
  getEarliestUnpaidDueDate,
  type DueLoanOverdueInput,
} from "@/shared/lib/whatsapp";
import { toast } from "sonner";
import { useTranslation } from "react-i18next";
import {
  ReceiptModal,
  type ReceiptModalCollection,
} from "@/features/collections/components/receipt-modal";
import { receiptDate } from "@/features/collections/lib/receipt";
import { businessDay } from "@/shared/lib/offline-workspace";

interface TodayCardItem {
  id: string;
  loanId: string;
  loanCode?: string;
  customerName: string;
  phone?: string | null;
  location: string;
  todayExpected: number;
  overdueAmount: number;
  amountDue: number;
  collectedToday: number;
  visitedToday: boolean;
  status: "collected" | "pending";
  daysOverdue: number;
  reminderDueDate: string;
}

const PresetAmountChip = ({
  amount,
  selected,
  onClick,
}: {
  amount: number;
  selected: boolean;
  onClick: () => void;
}) => (
  <Badge
    variant="outline"
    className={`cursor-pointer px-3 py-1.5 text-sm ${selected ? "bg-primary text-primary-foreground border-primary" : "bg-background hover:bg-muted"}`}
    onClick={onClick}
  >
    ₹{amount}
  </Badge>
);

const CollectionCard = ({
  item,
  isAccountant,
  pendingAmount,
  pendingEvidenceAmount,
  queueUnavailable,
  onReceipt,
}: {
  item: TodayCardItem;
  isAccountant: boolean;
  pendingAmount: number;
  pendingEvidenceAmount: number;
  queueUnavailable: boolean;
  onReceipt: (receipt: ReceiptModalCollection) => void;
}) => {
  const { t, i18n } = useTranslation();
  const amountInputId = useId();
  const [expanded, setExpanded] = useState(false);
  const [customAmount, setCustomAmount] = useState<number | "">(item.amountDue);
  const { mutateAsync: recordCollection, isPending } = useRecordCollection(
    item.loanId || item.id,
  );
  const isCollected = item.status === "collected";
  const [photoFile, setPhotoFile] = React.useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = React.useState<string | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const [isUploading, setIsUploading] = React.useState(false);
  const submitting = React.useRef(false);
  const [location, setLocation] = useState<{
    latitude: number;
    longitude: number;
  }>();

  useEffect(() => {
    setCustomAmount(item.amountDue);
  }, [item.amountDue]);

  const clearPhoto = () => {
    setPhotoFile(null);
    setPhotoPreview(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const captureLocation = () => {
    if (!navigator.geolocation) {
      toast.warning(t("recordHelp.locationFailed"));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocation({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        });
        toast.success(t("recordHelp.locationOk"));
      },
      () => toast.warning(t("recordHelp.locationFailed")),
      { timeout: 5000, enableHighAccuracy: false },
    );
  };

  const handlePhotoSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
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
      setPhotoPreview(typeof reader.result === "string" ? reader.result : null);
      toast.success(t("recordHelp.photoOk"));
    };
    reader.onerror = () => {
      clearPhoto();
      toast.error("Could not read the collection photo.");
    };
    reader.readAsDataURL(file);
  };

  const handleCollect = async () => {
    if (
      submitting.current ||
      pendingAmount > 0 ||
      pendingEvidenceAmount > 0 ||
      queueUnavailable
    )
      return;
    if (
      !customAmount ||
      !Number.isFinite(customAmount) ||
      customAmount <= 0 ||
      Math.abs(customAmount * 100 - Math.round(customAmount * 100)) > 1e-7
    ) {
      toast.error(t("recordHelp.amountError"));
      return;
    }
    submitting.current = true;
    setIsUploading(true);
    try {
      const payload: CollectionInput = {
        clientGeneratedId: crypto.randomUUID(),
        loanId: item.loanId || item.id,
        amount: Number(customAmount),
        collectionDate: businessDay(),
        collectedAt: new Date().toISOString(),
        collectionMethod: "cash",
        ...location,
        ...(photoFile
          ? { offlinePhotoBase64: await readCollectionPhoto(photoFile) }
          : {}),
      };
      const result = await recordCollection(payload);
      setExpanded(false);
      clearPhoto();
      setLocation(undefined);
      if (result.status === "pending") {
        toast.info(t("recordHelp.pending"));
        onReceipt({
          id: payload.clientGeneratedId,
          state: "provisional",
          amount: payload.amount,
          collectionDate: payload.collectionDate,
          collectionMethod: payload.collectionMethod,
          customerName: item.customerName,
          customerPhone: item.phone || undefined,
          loanId: payload.loanId,
          loanCode: item.loanCode,
        });
        return;
      }
      const recorded = result.acknowledgement.collection;
      toast.success(t("recordHelp.confirmed"));
      onReceipt({
        id: recorded.id,
        receiptNumber: recorded.receiptNumber ?? undefined,
        amount: recorded.amount,
        collectionDate: recorded.collectionDate,
        collectionMethod: recorded.collectionMethod,
        customerName: item.customerName,
        customerPhone: item.phone || undefined,
        loanId: recorded.loanId,
        loanCode: item.loanCode,
      });
    } catch (error: unknown) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Could not save the collection. Please retry.",
      );
    } finally {
      submitting.current = false;
      setIsUploading(false);
    }
  };
  const presetAmounts = [item.amountDue, 100, 200, 500, 1000]
    .filter((v, i, a) => a.indexOf(v) === i && v > 0)
    .sort((a, b) => a - b);

  return (
    <Card
      className={`glassmorphism transition-all overflow-hidden ${isCollected ? "bg-card/60 opacity-80" : "bg-card hover:bg-card/90"}`}
    >
      <div
        className={`h-1 w-full ${isCollected ? "bg-emerald-500" : "bg-amber-500"}`}
      />
      <CardContent className="p-4 sm:p-5">
        {pendingAmount > 0 && (
          <p
            role="status"
            className="mb-3 text-sm text-amber-700 dark:text-amber-400"
          >
            ₹{pendingAmount} saved on this device, pending sync. Do not collect
            this payment again.
          </p>
        )}
        {pendingEvidenceAmount > 0 && (
          <p
            role="status"
            className="mb-3 text-sm text-amber-700 dark:text-amber-400"
          >
            ₹{pendingEvidenceAmount} payment confirmed. Its photo is still saved
            on this device for retry. Sync the photo before recording another
            payment.
          </p>
        )}
        {/* Header Section */}
        <div
          className={`flex justify-between items-start ${!isCollected && !isAccountant ? "cursor-pointer" : ""}`}
          onClick={() =>
            !isCollected && !isAccountant && setExpanded(!expanded)
          }
        >
          <div className="flex items-center gap-3">
            <div
              className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${isCollected ? "bg-emerald-500/20 text-emerald-700 dark:text-emerald-400" : "bg-secondary text-secondary-foreground"}`}
            >
              {isCollected ? (
                <Check className="w-5 h-5" />
              ) : (
                <User className="w-5 h-5" />
              )}
            </div>
            <div>
              <h3 className="font-semibold text-lg line-clamp-1">
                {item.customerName}
              </h3>
              <div className="flex items-center text-sm text-muted-foreground mt-0.5">
                <Phone className="w-3 h-3 mr-1" /> {item.phone || "N/A"}
              </div>
            </div>
          </div>
          <div className="text-right shrink-0">
            <div className="font-bold text-lg flex items-center justify-end">
              <IndianRupee className="w-4 h-4 mr-1" /> {item.amountDue}
            </div>
            {isCollected ? (
              <Badge className="mt-1 bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30">
                {t("collection.collectedCaps")}
              </Badge>
            ) : (
              <div className="flex items-center justify-end mt-1 text-muted-foreground">
                <span className="text-xs mr-1">{t("collection.due")}</span>
                {!isAccountant &&
                  (expanded ? (
                    <ChevronUp className="w-4 h-4" />
                  ) : (
                    <ChevronDown className="w-4 h-4" />
                  ))}
              </div>
            )}
          </div>
        </div>

        {/* Expanded Collection Action Section */}
        {expanded && !isCollected && !isAccountant && (
          <div className="mt-4 pt-4 border-t border-border/50 animate-in slide-in-from-top-2">
            <p className="mb-3 text-sm text-muted-foreground">
              {t("recordHelp.optional")}
            </p>
            <div className="flex flex-wrap items-center gap-2 mb-3">
              <Button
                type="button"
                variant="outline"
                disabled={isPending || isUploading}
                onClick={(e) => {
                  e.stopPropagation();
                  captureLocation();
                }}
              >
                <MapPin className="w-4 h-4 mr-2" />
                {t(location ? "recordHelp.locationOk" : "recordHelp.location")}
              </Button>
              {photoPreview && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={(e) => {
                    e.stopPropagation();
                    clearPhoto();
                  }}
                  className="text-muted-foreground hover:text-destructive"
                >
                  <X className="w-4 h-4 mr-1" /> Remove photo
                </Button>
              )}
            </div>
            <div className="mb-3">
              <p className="text-sm font-medium mb-2 text-muted-foreground">
                {t("collection.selectAmount")}
              </p>
              <div className="flex flex-wrap gap-2">
                {presetAmounts.map((amt) => (
                  <PresetAmountChip
                    key={amt}
                    amount={amt}
                    selected={customAmount === amt}
                    onClick={() => setCustomAmount(amt)}
                  />
                ))}
              </div>
            </div>

            <div className="flex items-end gap-3 mt-4">
              <div className="flex-1">
                <label
                  htmlFor={amountInputId}
                  className="text-sm font-medium mb-1 block text-muted-foreground"
                >
                  {t("collection.customAmount")}
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                    <IndianRupee className="h-4 w-4 text-muted-foreground" />
                  </div>
                  <Input
                    id={amountInputId}
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={customAmount}
                    onChange={(e) =>
                      setCustomAmount(
                        e.target.value ? Number(e.target.value) : "",
                      )
                    }
                    className="pl-9 h-11 text-lg font-semibold bg-background/50"
                    onClick={(e) => e.stopPropagation()}
                  />
                </div>
              </div>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                capture="environment"
                className="hidden"
                ref={fileInputRef}
                onChange={handlePhotoSelect}
              />
              <Button
                type="button"
                variant="outline"
                aria-label={t("recordHelp.photo")}
                title={t("recordHelp.photo")}
                className={`h-11 w-11 p-0 shrink-0 ${photoPreview ? "border-primary text-primary bg-primary/10" : ""}`}
                onClick={(e) => {
                  e.stopPropagation();
                  fileInputRef.current?.click();
                }}
              >
                <Camera className="w-5 h-5" />
              </Button>
              <Button
                type="button"
                className="h-11 px-6 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold shadow-sm"
                onClick={(e) => {
                  e.stopPropagation();
                  handleCollect();
                }}
                disabled={
                  isPending ||
                  isUploading ||
                  !customAmount ||
                  pendingAmount > 0 ||
                  pendingEvidenceAmount > 0 ||
                  queueUnavailable
                }
              >
                {isPending || isUploading
                  ? t("collection.saving")
                  : t("collection.collect")}
              </Button>
            </div>
          </div>
        )}

        {/* Footer Actions */}
        <div className="flex items-center justify-between mt-4 pt-4 border-t border-border/50">
          <div className="flex items-center text-sm text-muted-foreground max-w-[60%]">
            <MapPin className="w-4 h-4 mr-1 text-primary/70 shrink-0" />
            <span className="truncate">{item.location}</span>
          </div>

          {!isCollected && (
            <Button
              size="sm"
              variant="ghost"
              disabled={!item.phone}
              title={!item.phone ? "No phone number available" : undefined}
              className="h-8 text-emerald-700 dark:text-[#25D366] hover:bg-emerald-500/10 hover:text-emerald-800 dark:hover:text-[#25D366] disabled:opacity-50 disabled:cursor-not-allowed"
              onClick={(e) => {
                e.stopPropagation();
                if (!item.phone) return;
                const msg = generateReminderMessage({
                  customerName: item.customerName,
                  dueAmount: item.amountDue,
                  dueDate: receiptDate(item.reminderDueDate, i18n.language),
                  daysOverdue: item.daysOverdue,
                });
                openWhatsApp(item.phone, msg);
              }}
            >
              <MessageCircle className="w-4 h-4 mr-1.5" />
              {t("collection.whatsapp")}
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
};

export function CollectionsTodayPage() {
  const { t } = useTranslation();
  const { user, session } = useAuth();
  const isAccountant = user?.userType === "staff" && user.role === "accountant";
  const [receipt, setReceipt] = useState<ReceiptModalCollection | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedDate, setSelectedDate] = useState(businessDay());
  const {
    data: collectionsResponse,
    isLoading,
    isError,
    refetch,
  } = useCollectionsToday(selectedDate);
  const { owner, pendingCollections, legacyCount, queueError, queueLoading } =
    usePendingCollections();
  const pendingCount = pendingCollections.length;
  const [isSyncing, setIsSyncing] = useState(false);
  const queryClient = useQueryClient();

  const collectionsRaw = useMemo(
    () => collectionsResponse ?? [],
    [collectionsResponse],
  );

  const collections = useMemo<TodayCardItem[]>(() => {
    return collectionsRaw.map((loan) => {
      const overdueInput = loan as typeof loan &
        DueLoanOverdueInput & { loanCode?: string };
      const earliestDue = getEarliestUnpaidDueDate(overdueInput);
      return {
        id: loan.loanId,
        loanId: loan.loanId,
        loanCode: overdueInput.loanCode,
        customerName: loan.customer?.fullName,
        phone: loan.customer?.phone,
        location: loan.customer?.address || "N/A",
        todayExpected: loan.todayExpected || 0,
        overdueAmount: loan.overdueAmount || 0,
        amountDue: loan.totalRemaining || 0,
        collectedToday: loan.collectedToday || 0,
        visitedToday: loan.visitedToday || false,
        status: (loan.totalRemaining || 0) <= 0 ? "collected" : "pending",
        daysOverdue: computeLoanDaysOverdue(overdueInput, selectedDate),
        reminderDueDate: earliestDue ?? selectedDate,
      };
    });
  }, [collectionsRaw, selectedDate]);

  const filteredCollections = useMemo(() => {
    if (!searchQuery) return collections;
    const lowerQuery = searchQuery.toLowerCase();
    return collections.filter(
      (c) =>
        c.customerName?.toLowerCase().includes(lowerQuery) ||
        c.phone?.includes(lowerQuery),
    );
  }, [collections, searchQuery]);

  const sortedCollections = useMemo(() => {
    return [...filteredCollections].sort((a, b) => {
      if (a.status === "collected" && b.status !== "collected") return 1;
      if (a.status !== "collected" && b.status === "collected") return -1;
      return 0;
    });
  }, [filteredCollections]);

  if (isLoading) {
    return (
      <div className="p-8 text-center text-muted-foreground flex flex-col items-center justify-center min-h-[50vh]">
        <div className="w-8 h-8 border-4 border-primary border-t-transparent rounded-full animate-spin mb-4"></div>
        {t("collection.loadingRoute")}
      </div>
    );
  }

  if (isError)
    return (
      <div className="space-y-3 p-6" role="alert">
        <h1>Collections could not be loaded</h1>
        <p>
          Reconnect or verify your sign-in and try again. Due amounts and
          customer counts are unavailable, not zero. Saved payments remain on
          this device.
        </p>
        <Button onClick={() => void refetch()}>Retry collections</Button>
      </div>
    );

  const totalCount = collections.length;
  const totalDueToday = collections.reduce(
    (sum, c) => sum + (c.todayExpected || 0),
    0,
  );
  const collectedAmount = collections.reduce(
    (sum, c) => sum + (c.collectedToday || 0),
    0,
  );
  const visitedCount = collections.filter((c) => c.visitedToday).length;
  const leftCount = totalCount - visitedCount;
  const progressPercent =
    totalCount > 0 ? Math.round((visitedCount / totalCount) * 100) : 0;

  const isToday = selectedDate === businessDay();
  const dateLabel = isToday
    ? "Today"
    : new Date(selectedDate + "T00:00:00").toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
      });

  return (
    <div className="container mx-auto p-4 max-w-2xl pb-24">
      {/* Header and Summary */}
      <div className="mb-6 space-y-4">
        {user?.userType === "staff" && user.role === "agent" && (
          <OfflineReadiness key={session?.user.id} session={session} />
        )}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground flex items-center">
            {t("collection.title")}
          </h1>
          <div className="flex items-center relative max-w-xs">
            <Calendar className="absolute left-3 z-10 w-4 h-4 text-foreground/60 pointer-events-none" />
            <Input
              type="date"
              aria-label="Collection date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="pl-9 h-10 w-full sm:w-[160px] bg-card/50"
            />
          </div>
        </div>

        {pendingCount > 0 && (
          <div className="bg-amber-500/10 border border-amber-500/30 rounded-lg p-3 flex items-center justify-between">
            <span className="text-sm text-amber-700 dark:text-amber-400">
              {pendingCount} collection(s) pending sync
            </span>
            <Button
              size="sm"
              variant="outline"
              disabled={isSyncing || !owner}
              onClick={async () => {
                if (!owner) return;
                setIsSyncing(true);
                try {
                  const result = await processSyncQueue(owner);
                  if (
                    result.synced > 0 ||
                    Object.keys(result.acknowledged).length > 0
                  ) {
                    await queryClient.invalidateQueries({
                      queryKey: ["collections"],
                    });
                    await queryClient.invalidateQueries({
                      queryKey: ["loans"],
                    });
                    await queryClient.invalidateQueries({
                      queryKey: ["reports"],
                    });
                    toast.success(
                      result.synced > 0
                        ? `Synced ${result.synced} collection(s)`
                        : "Payment confirmed. Photo delivery still needs retry.",
                    );
                  } else
                    toast.info(
                      "No collections synced. Saved entries remain on this device; check the messages below.",
                    );
                } catch (error: unknown) {
                  toast.error(
                    error instanceof Error
                      ? error.message
                      : "Sync failed. Your saved collections remain on this device.",
                  );
                } finally {
                  setIsSyncing(false);
                }
              }}
            >
              Sync Now
            </Button>
          </div>
        )}
        {queueError && (
          <p role="alert" className="text-sm text-destructive">
            {queueError}
          </p>
        )}
        {legacyCount > 0 && (
          <p
            role="alert"
            className="text-sm text-amber-700 dark:text-amber-400"
          >
            Older saved collections need account verification before they can
            sync. Contact your administrator and do not clear this device’s
            browser data.
          </p>
        )}
        {pendingCollections
          .filter((entry) => entry.lastError)
          .map((entry) => (
            <p
              key={entry.clientGeneratedId}
              role="alert"
              className="text-sm text-amber-700 dark:text-amber-400"
            >
              {entry.paymentAcknowledgement
                ? "Confirmed payment; photo pending"
                : "Saved collection"}{" "}
              {entry.clientGeneratedId.slice(0, 8)}: {entry.lastError}
            </p>
          ))}

        <p className="text-sm text-muted-foreground">
          Totals use the selected date. Visited means a recorded payment; a
          partial payment can still leave an amount due. Left means no recorded
          payment.
          {!isToday && (
            <>
              {" "}
              New payments are recorded for {businessDay()}, not the selected
              date.
            </>
          )}
        </p>
        {/* Stats Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <Card className="bg-card border-border">
            <CardContent className="p-3 text-center">
              <IndianRupee className="w-5 h-5 mx-auto mb-1 text-blue-600 dark:text-blue-400" />
              <p className="text-xs text-muted-foreground mb-0.5">
                {t("collection.due")}
              </p>
              <p className="text-sm font-bold text-foreground">
                ₹
                {totalDueToday.toLocaleString("en-IN", {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}
              </p>
            </CardContent>
          </Card>
          <Card className="bg-card border-border">
            <CardContent className="p-3 text-center">
              <Check className="w-5 h-5 mx-auto mb-1 text-emerald-600 dark:text-emerald-400" />
              <p className="text-xs text-muted-foreground mb-0.5">
                Collected
              </p>
              <p className="text-sm font-bold text-emerald-700 dark:text-emerald-400">
                ₹
                {collectedAmount.toLocaleString("en-IN", {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}
              </p>
            </CardContent>
          </Card>
          <Card className="bg-card border-border">
            <CardContent className="p-3 text-center">
              <User className="w-5 h-5 mx-auto mb-1 text-violet-600 dark:text-violet-400" />
              <p className="text-xs text-muted-foreground mb-0.5">
                {t("collection.visited")}
              </p>
              <p className="text-sm font-bold text-foreground">
                {visitedCount}/{totalCount}
              </p>
            </CardContent>
          </Card>
          <Card className="bg-card border-border">
            <CardContent className="p-3 text-center">
              <ListX className="w-5 h-5 mx-auto mb-1 text-amber-600 dark:text-amber-400" />
              <p className="text-xs text-muted-foreground mb-0.5">
                {t("collection.left")}
              </p>
              <p className="text-sm font-bold text-amber-700 dark:text-amber-400">
                {leftCount}
              </p>
            </CardContent>
          </Card>
        </div>

        {/* Progress Bar */}
        <div className="px-1">
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs text-muted-foreground">
              {dateLabel}: loans with a recorded payment
            </span>
            <span className="text-xs font-semibold text-primary">
              {progressPercent}%
            </span>
          </div>
          <div className="w-full bg-muted rounded-full h-2 overflow-hidden">
            <div
              className="bg-emerald-500 h-2 rounded-full transition-all duration-500"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </div>

        {/* Search */}
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 z-10 w-5 h-5 text-foreground/60 pointer-events-none" />
          <Input
            type="text"
            placeholder={t("collection.searchPlaceholder")}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-10 h-12 text-base rounded-full bg-card/50 backdrop-blur-sm border-border shadow-sm"
          />
        </div>
      </div>

      {/* Collections List */}
      {collections.length === 0 ? (
        <EmptyState
          icon={ListX}
          title={t("collection.noCollections")}
          description="No unpaid installments or recorded payments are available for this date in your permitted loan scope. An active loan may have its first installment later. Agents see only their assigned loans. Check the loan's repayment schedule and assignment."
        />
      ) : sortedCollections.length === 0 ? (
        <div className="text-center py-12 text-muted-foreground bg-card/20 rounded-lg border border-border">
          {t("collection.noCustomersFound", { query: searchQuery })}
        </div>
      ) : (
        <div className="space-y-4">
          {sortedCollections.map((item) => (
            <CollectionCard
              key={item.id}
              item={item}
              isAccountant={isAccountant}
              pendingAmount={pendingCollections
                .filter(
                  (entry) =>
                    entry.loanId === item.loanId &&
                    !entry.paymentAcknowledgement,
                )
                .reduce((sum, entry) => sum + entry.amount, 0)}
              pendingEvidenceAmount={pendingCollections
                .filter(
                  (entry) =>
                    entry.loanId === item.loanId &&
                    entry.paymentAcknowledgement,
                )
                .reduce((sum, entry) => sum + entry.amount, 0)}
              queueUnavailable={!!queueError || queueLoading}
              onReceipt={setReceipt}
            />
          ))}
        </div>
      )}
      <ReceiptModal
        open={!!receipt}
        collection={receipt}
        onClose={() => setReceipt(null)}
      />
    </div>
  );
}
