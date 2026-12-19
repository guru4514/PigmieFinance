import { useState } from 'react';
import { Card, CardHeader, CardTitle, CardContent } from '@/shared/components/ui/card';
import { Badge } from '@/shared/components/ui/badge';
import { Wallet, CreditCard, Activity, FileText, Download, AlertCircle } from 'lucide-react';
import { usePortalDashboard } from '../hooks/use-portal';
import { LoadingSpinner } from '@/shared/components/ui/loading-spinner';
import { Button } from '@/shared/components/ui/button';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { apiClient } from '@/shared/lib/api-client';
import { formatPortalCurrency, triggerBlobDownload } from '../lib/portal-contracts';

const LOAN_STATUS_STYLES: Record<string, string> = {
  active: 'bg-emerald-500/20 text-emerald-400 border-emerald-500/40',
  closed: 'bg-muted text-muted-foreground border-border',
  defaulted: 'bg-rose-500/20 text-rose-400 border-rose-500/40',
};

export function PortalDashboardPage() {
  const { data, isLoading, isError } = usePortalDashboard();
  const [isDownloading, setIsDownloading] = useState(false);

  const handleDownloadPassbook = async () => {
    try {
      setIsDownloading(true);
      const blob = await apiClient.portal.downloadPassbook();
      triggerBlobDownload(blob, 'my-passbook.pdf');
      toast.success('Passbook downloaded');
    } catch {
      toast.error('Failed to download passbook. Please try again.');
    } finally {
      setIsDownloading(false);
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
      <Card className="border-border bg-card backdrop-blur-xl">
        <CardContent className="p-8 text-center space-y-2">
          <AlertCircle className="w-10 h-10 text-destructive mx-auto" />
          <p className="font-medium text-foreground">Unable to load your portal account</p>
          <p className="text-sm text-muted-foreground">
            Please refresh the page or try again shortly.
          </p>
        </CardContent>
      </Card>
    );
  }

  const { me, loans, summary } = data;

  const stats = [
    {
      title: 'Active Loans',
      value: summary.totalActiveLoans,
      icon: CreditCard,
      color: 'text-blue-500',
    },
    {
      title: 'Total Disbursed',
      value: formatPortalCurrency(summary.totalDisbursed),
      icon: Wallet,
      color: 'text-purple-500',
    },
    {
      title: 'Total Outstanding',
      value: formatPortalCurrency(summary.totalOutstanding),
      icon: Activity,
      color: 'text-rose-500',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-foreground">Customer Portal</h1>
          <p className="text-muted-foreground mt-2">
            Welcome back, {me.fullName}! Here&apos;s an overview of your accounts.
          </p>
        </div>
        <Button
          variant="outline"
          className="border-border bg-muted hover:bg-muted"
          onClick={handleDownloadPassbook}
          disabled={isDownloading}
        >
          {isDownloading ? (
            <LoadingSpinner className="w-4 h-4 mr-2" />
          ) : (
            <Download className="w-4 h-4 mr-2" />
          )}
          Download My Passbook
        </Button>
      </div>

      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {stats.map((stat) => {
          const Icon = stat.icon;
          return (
            <Card key={stat.title} className="border-border bg-card backdrop-blur-xl">
              <CardContent className="p-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-muted-foreground">{stat.title}</p>
                    <p className="text-2xl font-bold mt-1">{stat.value}</p>
                  </div>
                  <div className={`p-3 rounded-full bg-muted ${stat.color}`}>
                    <Icon className="h-5 w-5" />
                  </div>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <div className="grid gap-6">
        <Card className="border-border bg-card backdrop-blur-xl">
          <CardHeader>
            <CardTitle>Your Loan Accounts</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              {loans.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground">
                  <FileText className="w-12 h-12 mx-auto mb-4 opacity-50" />
                  <p>You have no loans on record at the moment.</p>
                </div>
              ) : (
                loans.map((loan) => (
                  <div
                    key={loan.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-lg bg-muted border border-border transition-colors"
                  >
                    <div className="flex flex-col gap-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-medium text-foreground">
                          {loan.loanProduct?.name || 'Loan'}
                        </span>
                        <Badge
                          variant="outline"
                          className={
                            LOAN_STATUS_STYLES[loan.status] ||
                            'bg-amber-500/20 text-amber-400 border-amber-500/40'
                          }
                        >
                          {loan.status.replace(/_/g, ' ')}
                        </Badge>
                      </div>
                      <span className="text-xs text-muted-foreground">
                        Loan Code: {loan.loanCode}
                      </span>
                    </div>
                    <div className="flex items-center justify-between sm:justify-end gap-4">
                      <div className="flex flex-col sm:items-end">
                        <span className="font-semibold text-rose-400">
                          {formatPortalCurrency(loan.outstandingBalance)} Left
                        </span>
                        <span className="text-xs text-muted-foreground">
                          of {formatPortalCurrency(loan.principalAmount)}
                        </span>
                      </div>
                      <Link to={`/portal/loans/${loan.id}`}>
                        <Button className="bg-indigo-500 hover:bg-indigo-600 text-white">
                          View Details
                        </Button>
                      </Link>
                    </div>
                  </div>
                ))
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
