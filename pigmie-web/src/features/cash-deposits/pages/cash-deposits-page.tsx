import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/shared/lib/api-client";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/shared/components/ui/card";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/shared/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/shared/components/ui/dialog";
import { Badge } from "@/shared/components/ui/badge";
import { Wallet, CheckCircle } from "lucide-react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { toast } from "sonner";
import { format } from "date-fns";
import { useAuth } from "@/shared/hooks/use-auth";
import { useTranslation } from "react-i18next";

interface CashDeposit {
  id: string;
  agentId: string;
  agent?: { fullName: string };
  amount: number | string;
  status: "pending" | "verified" | "discrepancy";
  depositDate: string;
  verifiedAt?: string;
  notes?: string;
}

interface ReconciliationSummary {
  agentId: string;
  agentName: string;
  totalDeposited: number;
  openingBalance: number;
  closingBalance: number;
  totalCollected: number;
  pendingHandoverBalance: number;
  disputedHandoverBalance: number;
  totalReversed: number;
  reversalsRecordedInPeriod: number;
  isActive: boolean;
}

const money = (amount: number) =>
  `₹${amount.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const indiaDate = (date = new Date()) =>
  new Date(date.getTime() + 19800000).toISOString().slice(0, 10);

const depositSchema = z.object({
  amount: z
    .number()
    .finite()
    .min(0.01, "Amount must be greater than 0")
    .max(9999999999.99)
    .multipleOf(0.01, "Use up to two decimal places"),
  notes: z.string().optional(),
});

type DepositFormValues = z.infer<typeof depositSchema>;

export function CashDepositsPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const userRole = user?.userType === "staff" ? user.role : null;
  const staffId = user?.userType === "staff" ? user.id : undefined;
  const isAdmin =
    userRole === "org_admin" ||
    userRole === "branch_manager" ||
    userRole === "accountant";
  const canVerify = userRole === "org_admin" || userRole === "branch_manager";
  const canRecord = userRole === "agent" || canVerify;
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [startDate, setStartDate] = useState(() =>
    indiaDate(new Date(Date.now() - 30 * 86400000)),
  );
  const [endDate, setEndDate] = useState(() => indiaDate());
  const validRange =
    /^\d{4}-\d{2}-\d{2}$/.test(startDate) &&
    /^\d{4}-\d{2}-\d{2}$/.test(endDate) &&
    startDate <= endDate;
  const queryClient = useQueryClient();

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<DepositFormValues>({
    resolver: zodResolver(depositSchema),
  });

  const {
    data: deposits = [],
    isLoading,
    isError: depositsError,
  } = useQuery<CashDeposit[]>({
    queryKey: ["cash-deposits"],
    queryFn: async () => {
      const res = await apiClient.get("/cash-deposits");
      return res.data;
    },
  });

  const {
    data: summary,
    isLoading: summaryLoading,
    isError: summaryError,
  } = useQuery<ReconciliationSummary[]>({
    queryKey: ["cash-deposits-reconciliation", startDate, endDate],
    queryFn: async () => {
      const res = await apiClient.get(
        `/cash-deposits/reconciliation?startDate=${startDate}&endDate=${endDate}`,
      );
      return res.data;
    },
    enabled: isAdmin && validRange,
  });

  const recordMutation = useMutation({
    mutationFn: (data: DepositFormValues) =>
      apiClient.post("/cash-deposits", { ...data, depositDate: indiaDate() }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["cash-deposits"] });
      queryClient.invalidateQueries({
        queryKey: ["cash-deposits-reconciliation"],
      });
      toast.success("Cash handover recorded successfully");
      setIsDialogOpen(false);
      reset();
    },
    onError: () => toast.error("Failed to record cash handover"),
  });

  const verifyMutation = useMutation({
    mutationFn: (id: string) =>
      apiClient.post(`/cash-deposits/${id}/verify`, { status: "verified" }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["cash-deposits"] });
      queryClient.invalidateQueries({
        queryKey: ["cash-deposits-reconciliation"],
      });
      toast.success("Deposit verified successfully");
    },
    onError: () => toast.error("Failed to verify deposit"),
  });

  const onSubmit = (data: DepositFormValues) => {
    recordMutation.mutate(data);
  };

  return (
    <div className="p-6 space-y-6">
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            {" "}
            {t("deposits.title")}{" "}
          </h1>
          <p className="text-muted-foreground">
            Manage and verify daily cash handovers
          </p>
        </div>
        {canRecord && (
          <Button onClick={() => setIsDialogOpen(true)} className="gap-2">
            <Wallet className="w-4 h-4" />
            {t("deposits.recordDeposit")}
          </Button>
        )}
      </div>

      {isAdmin && (
        <div className="flex flex-wrap gap-4 items-end">
          <label className="space-y-1 text-sm">
            From
            <Input
              type="date"
              value={startDate}
              onChange={(event) => setStartDate(event.target.value)}
            />
          </label>
          <label className="space-y-1 text-sm">
            Through
            <Input
              type="date"
              value={endDate}
              onChange={(event) => setEndDate(event.target.value)}
            />
          </label>
          {!validRange && (
            <p role="alert" className="text-sm text-destructive">
              Choose valid dates with the start on or before the end.
            </p>
          )}
          {validRange && summaryLoading && (
            <p role="status" className="text-sm text-muted-foreground">
              Loading cash balances...
            </p>
          )}
          {validRange && summaryError && (
            <p role="alert" className="text-sm text-destructive">
              Cash balances could not be loaded. Try again before relying on
              these totals.
            </p>
          )}
        </div>
      )}

      {isAdmin && validRange && !summaryError && summary && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Card className="glass border-border">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                Unverified handovers through {endDate}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">
                ₹
                {summary
                  .reduce((sum, row) => sum + row.pendingHandoverBalance, 0)
                  .toLocaleString("en-IN", {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}
              </div>
            </CardContent>
          </Card>
          <Card className="glass border-border">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                Verified handovers from {startDate} through {endDate}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-emerald-400">
                ₹
                {summary
                  .reduce((sum, row) => sum + row.totalDeposited, 0)
                  .toLocaleString("en-IN", {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {isAdmin && validRange && !summaryError && summary && (
        <Card>
          <CardHeader>
            <CardTitle>Recorded cash balances</CardTitle>
            <p className="text-sm text-muted-foreground">
              Opening and closing balances use current record statuses and
              business dates. Closing = opening + cash collected − verified
              handovers. Pending and disputed handovers do not reduce the
              balance. Later reversals can change earlier balances; reversal
              activity is shown separately using India time. A reversal does not
              prove a cash refund. These ledger balances do not prove physical
              cash. Unverified and disputed amounts include earlier handovers
              through the selected end date.
            </p>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Staff</TableHead>
                  <TableHead>Opening</TableHead>
                  <TableHead>Collected</TableHead>
                  <TableHead>Verified handovers</TableHead>
                  <TableHead>Unverified</TableHead>
                  <TableHead>Disputed</TableHead>
                  <TableHead>Reversal activity</TableHead>
                  <TableHead>Closing</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {summary.map((row) => (
                  <TableRow key={row.agentId}>
                    <TableCell>
                      {row.agentName}
                      {!row.isActive && (
                        <Badge variant="outline" className="ml-2">
                          Inactive
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell>
                      ₹
                      {row.openingBalance.toLocaleString("en-IN", {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}
                    </TableCell>
                    <TableCell>
                      {money(row.totalCollected)}
                      {row.totalReversed > 0 && (
                        <p className="text-xs text-muted-foreground">
                          Excludes {money(row.totalReversed)} in reversed
                          receipts dated in this period
                        </p>
                      )}
                    </TableCell>
                    <TableCell>{money(row.totalDeposited)}</TableCell>
                    <TableCell>{money(row.pendingHandoverBalance)}</TableCell>
                    <TableCell>{money(row.disputedHandoverBalance)}</TableCell>
                    <TableCell>
                      {money(row.reversalsRecordedInPeriod)}
                    </TableCell>
                    <TableCell>
                      ₹
                      {row.closingBalance.toLocaleString("en-IN", {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}
                    </TableCell>
                  </TableRow>
                ))}
                {summary.length === 0 && (
                  <TableRow>
                    <TableCell
                      colSpan={8}
                      className="text-center text-muted-foreground"
                    >
                      No staff cash records in scope.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      <Card className="glass border-border">
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow className="border-border hover:bg-transparent">
                <TableHead>{t("nav.date")}</TableHead>
                {isAdmin && <TableHead>Agent</TableHead>}
                <TableHead> {t("deposits.amount")} </TableHead>
                <TableHead>{t("branches.status")}</TableHead>
                <TableHead className="text-right">
                  {t("loans.actions")}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell
                    colSpan={isAdmin ? 5 : 4}
                    className="text-center py-8 text-muted-foreground"
                  >
                    Loading cash handovers...
                  </TableCell>
                </TableRow>
              ) : depositsError ? (
                <TableRow>
                  <TableCell
                    colSpan={isAdmin ? 5 : 4}
                    className="text-center py-8 text-destructive"
                    role="alert"
                  >
                    Handovers could not be loaded. Reconnect and try again.
                  </TableCell>
                </TableRow>
              ) : deposits.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={isAdmin ? 5 : 4}
                    className="text-center py-8 text-muted-foreground"
                  >
                    No cash handovers found.
                  </TableCell>
                </TableRow>
              ) : (
                deposits.map((deposit) => (
                  <TableRow
                    key={deposit.id}
                    className="border-border hover:bg-muted"
                  >
                    <TableCell>
                      {format(new Date(deposit.depositDate), "MMM dd, yyyy")}
                    </TableCell>
                    {isAdmin && (
                      <TableCell>
                        {deposit.agent?.fullName || "Unknown Agent"}
                      </TableCell>
                    )}
                    <TableCell className="font-medium">
                      ₹
                      {Number(deposit.amount).toLocaleString("en-IN", {
                        maximumFractionDigits: 2,
                      })}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant="outline"
                        className={
                          deposit.status === "verified"
                            ? "bg-emerald-500/10 text-emerald-500 border-emerald-500/20"
                            : deposit.status === "discrepancy"
                              ? "bg-rose-500/10 text-rose-500 border-rose-500/20"
                              : "bg-amber-500/10 text-amber-500 border-amber-500/20"
                        }
                      >
                        {deposit.status.charAt(0).toUpperCase() +
                          deposit.status.slice(1)}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      {canVerify &&
                        deposit.agentId !== staffId &&
                        deposit.status === "pending" && (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="text-emerald-400 hover:text-emerald-300 hover:bg-emerald-500/10"
                            onClick={() => verifyMutation.mutate(deposit.id)}
                            disabled={verifyMutation.isPending}
                          >
                            <CheckCircle className="w-4 h-4 mr-2" />
                            Verify
                          </Button>
                        )}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent className="glass border-border">
          <DialogHeader>
            <DialogTitle>Record Cash Handover</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4 pt-4">
            <div className="space-y-2">
              <label className="text-sm font-medium">
                {" "}
                {t("deposits.amount")}{" "}
              </label>
              <Input
                type="number"
                min="0.01"
                step="0.01"
                {...register("amount", { valueAsNumber: true })}
                placeholder="Enter amount"
                className="bg-muted/50 border-border"
              />
              {errors.amount && (
                <p className="text-sm text-rose-500">{errors.amount.message}</p>
              )}
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Notes (Optional)</label>
              <Input
                {...register("notes")}
                placeholder="Any additional notes..."
                className="bg-muted/50 border-border"
              />
            </div>
            <div className="flex justify-end gap-3 pt-4">
              <Button
                type="button"
                variant="ghost"
                onClick={() => setIsDialogOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={recordMutation.isPending}>
                {t("deposits.recordDeposit")}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
