import { useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { Card, CardHeader, CardTitle, CardContent } from '@/shared/components/ui/card';
import { Button } from '@/shared/components/ui/button';
import { Badge } from '@/shared/components/ui/badge';
import { ArrowLeft, CheckCircle2, AlertCircle, Download, Receipt } from 'lucide-react';
import { toast } from 'sonner';
import { apiClient } from '@/shared/lib/api-client';
import { usePortalLoanDetails } from '../hooks/use-portal';
import { LoadingSpinner } from '@/shared/components/ui/loading-spinner';
import {
  formatPortalCurrency,
  formatPortalDate,
  triggerBlobDownload,
} from '../lib/portal-contracts';

const SCHEDULE_BADGE_STYLES: Record<string, string> = {
  paid: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
  overdue: 'bg-rose-500/10 text-rose-400 border-rose-500/20',
  waived: 'bg-muted text-muted-foreground border-border',
  partially_paid: 'bg-blue-500/10 text-blue-400 border-blue-500/20',
  pending: 'bg-amber-500/10 text-amber-400 border-amber-500/20',
};

export function PortalLoanDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { data, isLoading, isError } = usePortalLoanDetails(id || '');
  const [isDownloadingStatement, setIsDownloadingStatement] = useState(false);

  const handleDownloadStatement = async () => {
    if (!data?.loan) return;
    try {
      setIsDownloadingStatement(true);
      const blob = await apiClient.portal.downloadLoanStatement(data.loan.id);
      triggerBlobDownload(
        blob,
        `loan-statement-${data.loan.loanCode || data.loan.id}.pdf`,
      );
      toast.success('Loan statement downloaded');
    } catch {
      toast.error('Failed to download loan statement. Please try again.');
    } finally {
      setIsDownloadingStatement(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex h-[400px] items-center justify-center">
        <LoadingSpinner className="w-8 h-8 text-indigo-500" />
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="space-y-4">
        <Link to="/portal/dashboard">
          <Button variant="ghost" className="gap-2 hover:bg-muted">
            <ArrowLeft className="h-4 w-4" />
            Back to Portal
          </Button>
        </Link>
        <div className="flex h-[320px] items-center justify-center text-muted-foreground">
          Loan not found or unable to load loan details.
        </div>
      </div>
    );
  }

  const { loan, schedule, collections, summary } = data;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <Link to="/portal/dashboard">
            <Button variant="ghost" size="icon" aria-label="Back to portal dashboard" className="hover:bg-muted">
              <ArrowLeft className="h-5 w-5" />
            </Button>
          </Link>
          <div>
            <div className="flex items-center gap-3 flex-wrap">
              <h1 className="text-3xl font-bold tracking-tight text-foreground">
                {loan.loanProduct?.name || 'Loan Account'}
              </h1>
              <Badge
                variant="default"
                className={
                  loan.status === 'active'
                    ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/50'
                    : loan.status === 'closed'
                      ? 'bg-muted text-muted-foreground border-border'
                      : 'bg-amber-500/20 text-amber-400 border-amber-500/50'
                }
              >
                {loan.status.replace(/_/g, ' ')}
              </Badge>
            </div>
            <p className="text-muted-foreground mt-1">
              Loan Code: {loan.loanCode}
            </p>
          </div>
        </div>

        <Button
          variant="outline"
          className="border-border bg-muted hover:bg-muted"
          onClick={handleDownloadStatement}
          disabled={isDownloadingStatement}
        >
          {isDownloadingStatement ? (
            <LoadingSpinner className="w-4 h-4 mr-2" />
          ) : (
            <Download className="w-4 h-4 mr-2" />
          )}
          Download Statement
        </Button>
      </div>

      <div className="grid gap-6 md:grid-cols-3">
        <div className="md:col-span-2 space-y-6">
          <Card className="border-border bg-card backdrop-blur-xl">
            <CardHeader>
              <CardTitle className="text-foreground">Loan Summary</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-6">
                <div>
                  <p className="text-sm text-muted-foreground">Principal</p>
                  <p className="text-lg font-bold mt-1 text-foreground">
                    {formatPortalCurrency(loan.principalAmount)}
                  </p>
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">Interest Rate</p>
                  <p className="text-lg font-bold mt-1 text-foreground">
                    {loan.interestRateAnnual}% p.a.
                  </p>
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">Total Payable</p>
                  <p className="text-lg font-bold mt-1 text-foreground">
                    {formatPortalCurrency(summary.totalPayable)}
                  </p>
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">Paid Amount</p>
                  <p className="text-lg font-bold mt-1 text-emerald-400">
                    {formatPortalCurrency(summary.totalPaid)}
                  </p>
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">Outstanding</p>
                  <p className="text-lg font-bold mt-1 text-rose-400">
                    {formatPortalCurrency(loan.outstandingBalance)}
                  </p>
                </div>
              </div>

              <div className="mt-8 pt-6 border-t border-border">
                <div className="flex justify-between items-center mb-2">
                  <span className="text-sm font-medium text-foreground">Repayment Progress</span>
                  <span className="text-sm font-medium text-emerald-400">{summary.progressPercent}%</span>
                </div>
                <div className="h-2 w-full bg-muted rounded-full overflow-hidden">
                  <div
                    className="h-full bg-emerald-500 rounded-full"
                    style={{ width: `${summary.progressPercent}%` }}
                  />
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="border-border bg-card backdrop-blur-xl">
            <CardHeader>
              <CardTitle className="text-foreground">Repayment Schedule</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-4 max-h-[400px] overflow-y-auto pr-2 custom-scrollbar">
                {schedule.length === 0 ? (
                  <div className="text-center p-4 text-muted-foreground">No schedule generated yet.</div>
                ) : (
                  schedule.map((installment) => (
                    <div
                      key={installment.id}
                      className="flex items-center justify-between p-4 rounded-lg bg-muted border border-border"
                    >
                      <div className="flex items-center gap-4">
                        {installment.status === 'paid' ? (
                          <CheckCircle2 className="h-6 w-6 text-emerald-500" />
                        ) : installment.status === 'overdue' ? (
                          <AlertCircle className="h-6 w-6 text-rose-500" />
                        ) : (
                          <AlertCircle className="h-6 w-6 text-amber-500" />
                        )}
                        <div>
                          <p className="font-medium text-foreground">
                            Installment {installment.installmentNumber}
                          </p>
                          <p className="text-sm text-muted-foreground">
                            {formatPortalDate(installment.dueDate)}
                          </p>
                        </div>
                      </div>
                      <div className="text-right space-y-1">
                        <p className="font-bold text-foreground">
                          {formatPortalCurrency(installment.dueAmount)}
                        </p>
                        {installment.paidAmount > 0 && installment.status !== 'paid' && (
                          <p className="text-xs text-muted-foreground">
                            Paid {formatPortalCurrency(installment.paidAmount)}
                          </p>
                        )}
                        <Badge
                          variant="outline"
                          className={
                            SCHEDULE_BADGE_STYLES[installment.status] ||
                            SCHEDULE_BADGE_STYLES.pending
                          }
                        >
                          {installment.status.replace(/_/g, ' ')}
                        </Badge>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </CardContent>
          </Card>

          <Card className="border-border bg-card backdrop-blur-xl">
            <CardHeader>
              <CardTitle className="text-foreground flex items-center gap-2">
                <Receipt className="h-5 w-5 text-primary" />
                Payment History
              </CardTitle>
            </CardHeader>
            <CardContent>
              {collections.length === 0 ? (
                <div className="text-center p-4 text-muted-foreground">
                  No payments recorded yet.
                </div>
              ) : (
                <div className="space-y-3 max-h-[320px] overflow-y-auto pr-2 custom-scrollbar">
                  {collections.map((collection) => (
                    <div
                      key={collection.id}
                      className="flex items-center justify-between p-3 rounded-lg bg-muted border border-border"
                    >
                      <div>
                        <p className="font-medium text-foreground">
                          {collection.receiptNumber || `Payment ${collection.id.slice(0, 8)}`}
                        </p>
                        <p className="text-xs text-muted-foreground capitalize">
                          {formatPortalDate(collection.collectionDate)} • {collection.collectionMethod}
                        </p>
                      </div>
                      <div className="text-right space-y-1">
                        <p
                          className={`font-semibold ${
                            collection.status === 'reversed'
                              ? 'text-muted-foreground line-through'
                              : 'text-emerald-400'
                          }`}
                        >
                          {formatPortalCurrency(collection.amount)}
                        </p>
                        <Badge
                          variant="outline"
                          className={
                            collection.status === 'reversed'
                              ? 'bg-rose-500/10 text-rose-400 border-rose-500/20'
                              : 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                          }
                        >
                          {collection.status}
                        </Badge>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6">
          <Card className="border-border bg-card backdrop-blur-xl">
            <CardHeader>
              <CardTitle className="text-foreground">Next Payment Due</CardTitle>
            </CardHeader>
            <CardContent>
              {summary.nextInstallment ? (
                <div className="text-center py-4 space-y-2">
                  <p className="text-4xl font-bold text-amber-400">
                    {formatPortalCurrency(summary.nextInstallment.remainingAmount)}
                  </p>
                  <p className="text-muted-foreground">
                    Installment #{summary.nextInstallment.installmentNumber} due on{' '}
                    {formatPortalDate(summary.nextInstallment.dueDate)}
                  </p>
                  {summary.nextInstallment.paidAmount > 0 && (
                    <p className="text-xs text-muted-foreground">
                      {formatPortalCurrency(summary.nextInstallment.paidAmount)} paid of{' '}
                      {formatPortalCurrency(summary.nextInstallment.dueAmount)}
                    </p>
                  )}
                  <p className="text-xs text-muted-foreground pt-3 border-t border-border">
                    Pay through your assigned field agent or branch office.
                  </p>
                </div>
              ) : (
                <div className="text-center py-4">
                  <CheckCircle2 className="w-12 h-12 text-emerald-500 mx-auto mb-4" />
                  <p className="text-lg font-medium text-foreground">All Caught Up!</p>
                  <p className="text-sm text-muted-foreground mt-1">No pending installments.</p>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
