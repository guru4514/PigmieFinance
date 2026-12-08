import { useQuery } from '@tanstack/react-query';
import { apiClient } from '@/shared/lib/api-client';
import { extractApiErrorMessage } from '@/shared/lib/utils';
import { Card, CardContent, CardHeader, CardTitle } from '@/shared/components/ui/card';
import { Button } from '@/shared/components/ui/button';
import { AlertCircle, Loader2 } from 'lucide-react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/shared/components/ui/table';
import { useTranslation } from 'react-i18next';
import { computeBranchBarPercent } from '../utils/report-contracts';

interface BranchComparisonRow {
  branch_id: string;
  branch_name: string;
  active_loans_count: number;
  total_outstanding_amount: number;
  collections_this_month: number;
  overdue_count: number;
  number_of_customers: number;
  number_of_agents: number;
}

const formatCurrency = (amount: number) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(amount);

export function BranchComparisonPage() {
  const { t } = useTranslation();
  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['branch-comparison'],
    queryFn: async () => {
      const res = await apiClient.get('/reports/branch-comparison');
      return res.data;
    },
  });

  if (isLoading) {
    return (
      <div className="flex justify-center items-center h-full min-h-[400px]">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (isError) {
    return (
      <div className="p-6">
        <div
          role="alert"
          className="rounded-lg border border-destructive/40 bg-destructive/10 p-8 text-center space-y-3"
        >
          <AlertCircle className="h-8 w-8 text-destructive mx-auto" />
          <p className="text-sm font-medium text-destructive">
            {extractApiErrorMessage(error, 'Could not load branch comparison data.')}
          </p>
          <Button variant="outline" size="sm" onClick={() => void refetch()}>
            Retry
          </Button>
        </div>
      </div>
    );
  }

  const branches: BranchComparisonRow[] = data?.data || [];

  const maxOutstanding = Math.max(...branches.map((b) => b.total_outstanding_amount || 0), 1);
  const maxCollections = Math.max(...branches.map((b) => b.collections_this_month || 0), 1);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-foreground mb-2">
          {t('reports.branchComparison')}
        </h1>
        <p className="text-muted-foreground">Compare performance metrics across branches</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Overview</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-6">
            {branches.map((branch) => {
              const outstandingWidth = computeBranchBarPercent(
                branch.total_outstanding_amount || 0,
                maxOutstanding,
              );
              const collectionsWidth = computeBranchBarPercent(
                branch.collections_this_month || 0,
                maxCollections,
              );

              return (
                <div key={branch.branch_id} className="space-y-2.5">
                  <div className="flex justify-between items-center text-sm font-medium">
                    <span>{branch.branch_name}</span>
                  </div>

                  <div className="space-y-2">
                    <div className="space-y-1">
                      <div className="flex justify-between text-xs text-muted-foreground">
                        <span>Outstanding</span>
                        <span className="font-medium text-foreground">
                          {formatCurrency(branch.total_outstanding_amount || 0)}
                        </span>
                      </div>
                      <div className="w-full h-2.5 bg-secondary rounded-full overflow-hidden">
                        <div
                          className="h-full bg-blue-500 rounded-full transition-all"
                          style={{ width: `${outstandingWidth}%` }}
                        />
                      </div>
                    </div>

                    <div className="space-y-1">
                      <div className="flex justify-between text-xs text-muted-foreground">
                        <span>Collections (Month)</span>
                        <span className="font-medium text-foreground">
                          {formatCurrency(branch.collections_this_month || 0)}
                        </span>
                      </div>
                      <div className="w-full h-2.5 bg-secondary rounded-full overflow-hidden">
                        <div
                          className="h-full bg-emerald-500 rounded-full transition-all"
                          style={{ width: `${collectionsWidth}%` }}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
            {branches.length === 0 && (
              <div className="text-center text-muted-foreground py-8">
                No branch data available
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Detailed Metrics</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="rounded-md border overflow-x-auto">
            <Table className="min-w-full">
              <TableHeader>
                <TableRow>
                  <TableHead>Branch</TableHead>
                  <TableHead className="text-right">Customers</TableHead>
                  <TableHead className="text-right">Agents</TableHead>
                  <TableHead className="text-right">Active Loans</TableHead>
                  <TableHead className="text-right">Overdue</TableHead>
                  <TableHead className="text-right">Outstanding</TableHead>
                  <TableHead className="text-right">Collections (Month)</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {branches.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center text-muted-foreground py-8">
                      No branch data available
                    </TableCell>
                  </TableRow>
                ) : (
                  branches.map((branch) => (
                    <TableRow key={branch.branch_id}>
                      <TableCell className="font-medium">{branch.branch_name}</TableCell>
                      <TableCell className="text-right">{branch.number_of_customers}</TableCell>
                      <TableCell className="text-right">{branch.number_of_agents}</TableCell>
                      <TableCell className="text-right">{branch.active_loans_count}</TableCell>
                      <TableCell className="text-right">
                        <span className={branch.overdue_count > 0 ? 'text-destructive font-medium' : ''}>
                          {branch.overdue_count}
                        </span>
                      </TableCell>
                      <TableCell className="text-right">{formatCurrency(branch.total_outstanding_amount)}</TableCell>
                      <TableCell className="text-right">{formatCurrency(branch.collections_this_month)}</TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
