import React from 'react';
import { useLoans } from '../hooks/use-loans';
import {
  applyListFilterChange,
  buildLoanListParams,
  LoanListFilterState,
} from '@/features/customers/lib/list-query';
import { LoanStatusBadge } from '../components/loan-status-badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/shared/components/ui/card';
import { Button } from '@/shared/components/ui/button';
import { Input } from '@/shared/components/ui/input';
import { Plus, Search, FileText } from 'lucide-react';
import { Link } from 'react-router-dom';
import { RoleGate } from '@/shared/components/auth/role-gate';
import { EmptyState } from '@/shared/components/ui/empty-state';
import { useAuth } from '@/shared/hooks/use-auth';
import { useTranslation } from 'react-i18next';

export const LoansListPage: React.FC = () => {
  const { t } = useTranslation();
  const { user } = useAuth();
  const isAccountant = user?.userType === 'staff' && user.role === 'accountant';
  const staffUserId = user?.userType === 'staff' ? user.id : undefined;

  const [searchInput, setSearchInput] = React.useState('');
  const [filterState, setFilterState] = React.useState<LoanListFilterState>({
    page: 1,
    search: '',
    filterMode: 'all',
  });

  React.useEffect(() => {
    if (searchInput === filterState.search) return;
    const timer = window.setTimeout(() => {
      setFilterState((prev) => applyListFilterChange(prev, { search: searchInput }));
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput, filterState.search]);

  const queryParams = React.useMemo(
    () =>
      buildLoanListParams({
        page: filterState.page,
        search: filterState.search,
        filterMode: filterState.filterMode,
        currentUserId: staffUserId,
      }),
    [filterState.page, filterState.search, filterState.filterMode, staffUserId],
  );

  const { data: loansResponse, isLoading: loading, isFetching, isError, refetch } = useLoans(queryParams);
  const loans = loansResponse?.data || [];
  const totalPages = Math.max(1, Number(loansResponse?.meta?.totalPages) || 1);
  const totalCount = typeof loansResponse?.meta?.total === 'number'
    ? loansResponse.meta.total
    : loans.length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground tracking-tight">{t('loans.title')}</h1>
          <p className="text-sm text-muted-foreground mt-1">{t('loans.subtitle')}</p>
        </div>
        <RoleGate allowedRoles={['org_admin', 'branch_manager', 'agent']}>
          <Button className="bg-primary hover:bg-primary/90 text-primary-foreground gap-2" asChild>
            <Link to="/app/loans/new">
              <Plus className="h-4 w-4" />
              {t('loans.newLoan')}
            </Link>
          </Button>
        </RoleGate>
      </div>

      <Card className="border-border bg-card backdrop-blur-xl">
        <CardHeader className="border-b border-border pb-4">
          <div className="flex flex-col sm:flex-row gap-4 justify-between">
            <CardTitle className="text-lg font-medium text-foreground flex items-center gap-2">
              {t('loans.allLoans')}
            </CardTitle>
            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              <Button 
                variant={filterState.filterMode === 'all' ? 'default' : 'outline'} 
                onClick={() =>
                  setFilterState((prev) =>
                    applyListFilterChange(prev, { filterMode: 'all' }),
                  )
                }
                size="sm"
                className={filterState.filterMode === 'all' ? '' : 'border-border text-foreground/80'}
              >
                {t('loans.all')}
              </Button>
              <Button 
                variant={filterState.filterMode === 'my' ? 'default' : 'outline'} 
                onClick={() =>
                  setFilterState((prev) =>
                    applyListFilterChange(prev, { filterMode: 'my' }),
                  )
                }
                size="sm"
                className={filterState.filterMode === 'my' ? '' : 'border-border text-foreground/80'}
              >
                {t('loans.myAssignments')}
              </Button>
              <div className="relative w-full sm:w-64">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-foreground/60 pointer-events-none" />
                <Input 
                  placeholder={t('loans.searchPlaceholder')}
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  className="pl-9 w-full bg-muted border-border text-foreground placeholder:text-muted-foreground h-9"
                />
              </div>
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <div className="p-8 text-center text-muted-foreground">{t('loans.loading')}</div>
          ) : isError ? (
            <div role="alert" className="p-8 text-center space-y-3">
              <p className="text-muted-foreground">Failed to load loans.</p>
              <Button variant="outline" onClick={() => void refetch()}>Retry</Button>
            </div>
          ) : loans.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={FileText}
                title={t('loans.noActive')}
                description={t('loans.noActiveDesc')}
                actionLabel={isAccountant ? undefined : t('loans.newLoan')}
                actionHref={isAccountant ? undefined : "/app/loans/new"}
              />
            </div>
          ) : (
            <div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm text-foreground/80">
                  <thead className="bg-muted text-xs uppercase text-muted-foreground border-b border-border">
                    <tr>
                      <th className="px-6 py-4 font-medium">{t('loans.loanId')}</th>
                      <th className="px-6 py-4 font-medium">{t('loans.borrower')}</th>
                      <th className="px-6 py-4 font-medium">{t('dashboard.amount')}</th>
                      <th className="px-6 py-4 font-medium">{t('loans.balance')}</th>
                      <th className="px-6 py-4 font-medium">{t('dashboard.status')}</th>
                      <th className="px-6 py-4 font-medium text-right">{t('loans.actions')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/10">
                    {loans.map((loan: any) => (
                      <tr key={loan.id} className="hover:bg-muted transition-colors">
                        <td className="px-6 py-4 font-medium text-foreground">{loan.loanCode || loan.id.slice(0, 8)}</td>
                        <td className="px-6 py-4">{loan.customer?.fullName || loan.customerId}</td>
                        <td className="px-6 py-4 font-medium">₹{Number(loan.principalAmount ?? loan.amount ?? 0).toLocaleString('en-IN')}</td>
                        <td className="px-6 py-4">
                          {['active', 'closed', 'defaulted', 'written_off'].includes(loan.status) 
                            ? `₹${Number(loan.outstandingBalance ?? 0).toLocaleString('en-IN')}`
                            : <span className="text-muted-foreground text-sm" title={t('loans.notDisbursed')}>—</span>
                          }
                        </td>
                        <td className="px-6 py-4">
                          <LoanStatusBadge status={loan.status} />
                        </td>
                        <td className="px-6 py-4 text-right">
                          <Button variant="ghost" size="sm" className="text-primary hover:text-primary-foreground hover:bg-primary/20" asChild>
                            <Link to={`/app/loans/${loan.id}`}>
                              {t('loans.view')}
                            </Link>
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex flex-col sm:flex-row justify-between items-center gap-3 px-6 py-3 border-t border-border bg-muted/40">
                <span className="text-sm text-muted-foreground">
                  Page {filterState.page} of {totalPages} ({totalCount} total)
                </span>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={filterState.page <= 1 || isFetching}
                    onClick={() =>
                      setFilterState((prev) => ({ ...prev, page: Math.max(1, prev.page - 1) }))
                    }
                  >
                    Previous
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={filterState.page >= totalPages || isFetching}
                    onClick={() =>
                      setFilterState((prev) => ({
                        ...prev,
                        page: Math.min(totalPages, prev.page + 1),
                      }))
                    }
                  >
                    Next
                  </Button>
                </div>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
};

