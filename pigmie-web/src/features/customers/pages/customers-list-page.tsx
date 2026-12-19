import React from 'react';
import { useCustomers } from '../hooks/use-customers';
import {
  applyListFilterChange,
  buildCustomerListParams,
  CustomerListFilterState,
  KycFilter,
} from '../lib/list-query';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/shared/components/ui/table';
import { Button } from '@/shared/components/ui/button';
import { Badge } from '@/shared/components/ui/badge';
import { LoadingSpinner } from '@/shared/components/ui/loading-spinner';
import { Plus, Search, MoreHorizontal, Users } from 'lucide-react';
import { Input } from '@/shared/components/ui/input';
import { Link, useSearchParams } from 'react-router-dom';
import { EmptyState } from '@/shared/components/ui/empty-state';
import { useAuth } from '@/shared/hooks/use-auth';
import { RoleGate } from '@/shared/components/auth/role-gate';
import { useBranches } from '@/features/branches/hooks/use-branches';
import { useTranslation } from 'react-i18next';

export const CustomersListPage = () => {
  const { user } = useAuth();
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();
  const urlSearch = searchParams.get('search') ?? '';
  const isAccountant = user?.userType === 'staff' && user.role === 'accountant';
  const staffUserId = user?.userType === 'staff' ? user.id : undefined;

  const [searchInput, setSearchInput] = React.useState(urlSearch);
  const { data: branches = [] } = useBranches();
  const [filterState, setFilterState] = React.useState<CustomerListFilterState>(() => ({
    page: 1,
    search: urlSearch,
    kycStatus: 'all',
    branchId: 'all',
    filterMode: 'all',
  }));

  React.useEffect(() => {
    if (urlSearch === filterState.search && urlSearch === searchInput) return;
    setSearchInput(urlSearch);
    setFilterState((prev) => applyListFilterChange(prev, { search: urlSearch }));
    // Only sync when URL query param itself changes (e.g. sidebar search navigation).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlSearch]);

  React.useEffect(() => {
    if (searchInput === filterState.search) return;
    const timer = window.setTimeout(() => {
      setFilterState((prev) => applyListFilterChange(prev, { search: searchInput }));
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput, filterState.search]);

  const queryParams = React.useMemo(
    () =>
      buildCustomerListParams({
        page: filterState.page,
        search: filterState.search,
        kycStatus: filterState.kycStatus,
        branchId: filterState.branchId,
        filterMode: filterState.filterMode,
        currentUserId: staffUserId,
      }),
    [filterState.page, filterState.search, filterState.kycStatus, filterState.branchId, filterState.filterMode, staffUserId],
  );

  const { data: customersResponse, isLoading, isFetching, isError, refetch } = useCustomers(queryParams);
  const customers = customersResponse?.data || [];
  const totalPages = Math.max(1, Number(customersResponse?.meta?.totalPages) || 1);
  const totalCount = typeof customersResponse?.meta?.total === 'number'
    ? customersResponse.meta.total
    : customers.length;

  return (
    <div className="space-y-6 p-2 sm:p-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-foreground">{t('customers.title')}</h1>
          <p className="text-muted-foreground mt-1 text-muted-foreground">{t('customers.subtitle')}</p>
        </div>
        <RoleGate allowedRoles={['org_admin', 'branch_manager', 'agent']}>
          <div className="flex flex-wrap gap-2">
            <RoleGate allowedRoles={['org_admin', 'branch_manager']}>
              <Button variant="outline" className="border-border text-foreground/80 hover:bg-muted hover:text-foreground" asChild>
                <Link to="/app/customers/import">
                  {t('customers.importCsv')}
                </Link>
              </Button>
            </RoleGate>
            <Button className="bg-primary hover:bg-primary/90 text-primary-foreground gap-2" asChild>
              <Link to="/app/customers/new">
                <Plus className="w-4 h-4" /> {t('customers.addCustomer')}
              </Link>
            </Button>
          </div>
        </RoleGate>
      </div>

      <div className="flex flex-col lg:flex-row items-stretch lg:items-center gap-3 bg-card p-4 rounded-lg border border-border">
        <div className="relative flex-1 min-w-0">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input 
            placeholder={t('customers.searchPlaceholder')}
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            className="pl-9 bg-muted border-border text-foreground w-full lg:max-w-md"
          />
        </div>
        <div className="flex flex-wrap gap-2 items-center">
          <select 
            aria-label="Filter by branch"
            className="bg-muted border border-border text-foreground rounded-md px-3 py-2 text-sm whitespace-nowrap"
            value={filterState.branchId}
            onChange={(e) =>
              setFilterState((prev) =>
                applyListFilterChange(prev, { branchId: e.target.value }),
              )
            }
          >
            <option value="all">All Branches</option>
            {branches.map((branch) => (
              <option key={branch.id} value={branch.id}>
                {branch.name}
              </option>
            ))}
          </select>
          <select 
            aria-label="Filter by KYC status"
            className="bg-muted border border-border text-foreground rounded-md px-3 py-2 text-sm whitespace-nowrap"
            value={filterState.kycStatus}
            onChange={(e) =>
              setFilterState((prev) =>
                applyListFilterChange(prev, { kycStatus: e.target.value as KycFilter }),
              )
            }
          >
            <option value="all">{t('customers.allKyc')}</option>
            <option value="not_submitted">{t('customers.notSubmitted')}</option>
            <option value="submitted">{t('customers.submitted')}</option>
            <option value="verified">{t('customers.verified')}</option>
            <option value="rejected">{t('customers.rejected')}</option>
          </select>
          <Button 
            variant={filterState.filterMode === 'all' ? 'default' : 'outline'} 
            onClick={() =>
              setFilterState((prev) =>
                applyListFilterChange(prev, { filterMode: 'all' }),
              )
            }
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
            className={filterState.filterMode === 'my' ? '' : 'border-border text-foreground/80'}
          >
            {t('loans.myAssignments')}
          </Button>
        </div>
      </div>

      {isLoading ? (
        <div className="flex h-full items-center justify-center min-h-[300px]">
          <LoadingSpinner className="w-8 h-8 text-primary" />
        </div>
      ) : isError ? (
        <div role="alert" className="border border-border rounded-lg bg-card p-8 text-center space-y-3">
          <p className="text-muted-foreground">Failed to load customers.</p>
          <Button variant="outline" onClick={() => void refetch()}>Retry</Button>
        </div>
      ) : customers.length === 0 ? (
          <EmptyState 
            icon={Users} 
            title={t('customers.noCustomers')} 
            description={t('customers.noCustomersDesc')} 
            actionLabel={isAccountant ? undefined : t('customers.addCustomer')} 
            actionHref={isAccountant ? undefined : "/app/customers/new"} 
          />
        ) : (
          <div className="border border-border rounded-lg overflow-x-auto bg-card">
            <Table>
              <TableHeader className="bg-muted">
                <TableRow className="border-border hover:bg-transparent">
                  <TableHead className="text-muted-foreground">{t('customers.name')}</TableHead>
                  <TableHead className="text-muted-foreground">{t('customers.contact')}</TableHead>
                  <TableHead className="text-muted-foreground">{t('dashboard.status')}</TableHead>
                  <TableHead className="text-muted-foreground">KYC</TableHead>
                  <TableHead className="text-muted-foreground">{t('customers.joinDate')}</TableHead>
                  <TableHead className="text-muted-foreground text-right">{t('loans.actions')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {customers.map((customer: any) => (
                  <TableRow key={customer.id} className="border-border hover:bg-muted">
                    <TableCell className="font-medium text-foreground">
                      {customer.fullName}
                    </TableCell>
                    <TableCell>
                      {customer.email ? (
                        <>
                          <div className="text-sm text-foreground/80">{customer.email}</div>
                          <div className="text-xs text-muted-foreground">{customer.phone}</div>
                        </>
                      ) : (
                        <div className="text-sm text-foreground/80">{customer.phone}</div>
                      )}
                    </TableCell>
                    <TableCell>
                      <Badge 
                        variant={customer.isActive ? 'default' : 'secondary'}
                        className={
                          customer.isActive ? 'bg-emerald-500/10 text-emerald-500 hover:bg-emerald-500/20 border-emerald-500/20' : 
                          'bg-muted text-muted-foreground border-muted-foreground/20'
                        }
                      >
                        {customer.isActive ? 'Active' : 'Inactive'}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Badge 
                        variant="outline"
                        className={`whitespace-nowrap ${
                          customer.kycStatus === 'verified' ? 'border-emerald-500 text-emerald-500' :
                          customer.kycStatus === 'rejected' ? 'border-red-500 text-red-500' :
                          customer.kycStatus === 'submitted' ? 'border-amber-500 text-amber-500' :
                          'border-border text-muted-foreground'
                        }`}
                      >
                        {customer.kycStatus?.replace('_', ' ').toUpperCase() || t('customers.notSubmittedCaps')}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-muted-foreground">{customer.createdAt ? new Date(customer.createdAt).toLocaleDateString() : 'N/A'}</TableCell>
                    <TableCell className="text-right">
                      <Button variant="ghost" size="icon" className="text-muted-foreground hover:text-foreground hover:bg-muted" asChild>
                        <Link to={`/app/customers/${customer.id}`} aria-label={`View ${customer.fullName}`}>
                          <MoreHorizontal className="w-4 h-4" />
                        </Link>
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <div className="flex flex-col sm:flex-row justify-between items-center gap-3 px-4 py-3 border-t border-border bg-muted/40">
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
    </div>
  );
};
