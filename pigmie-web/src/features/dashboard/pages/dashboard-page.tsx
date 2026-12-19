import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/shared/hooks/use-auth';
import { Users, Banknote, AlertCircle, TrendingUp, CreditCard, Activity } from 'lucide-react';
import { apiClient } from '../../../shared/lib/api-client';
import { KPICard } from '../components/kpi-card';
import { LoadingSpinner } from '../../../shared/components/ui/loading-spinner';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../../shared/components/ui/table';
import { Badge } from '../../../shared/components/ui/badge';
import { useCollectionsToday } from '../../collections/hooks/use-collections';
import { useTranslation } from 'react-i18next';
import { formatAuditAction, formatAuditEntityType } from '@/shared/lib/format-audit';

export function DashboardPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const isOrgAdmin = user?.userType === 'staff' && user.role === 'org_admin';
  const isAgent = user?.userType === 'staff' && user.role === 'agent';
  const { data: summaryRes, isLoading, isError: summaryFailed, refetch: retrySummary } = useQuery({
    queryKey: ['reports', 'dashboard-summary'],
    queryFn: () => apiClient.get('/reports/dashboard-summary').then(res => res.data),
  });
  const summary = summaryRes?.data || summaryRes;

  const { data: collectionsRaw, isError: dueFailed } = useCollectionsToday();
  const dueCollections = collectionsRaw ?? [];

  const { data: activityRes } = useQuery({
    queryKey: ['dashboard', 'recent-activity'],
    queryFn: () => apiClient.get('/audit-logs?limit=5').then(res => res.data).catch(() => []),
    enabled: isOrgAdmin,
  });
  const activities = activityRes?.data || activityRes || [];

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 0
    }).format(amount);
  };

  if (summaryFailed) return <div role="alert" className="space-y-3 p-6"><h1>Dashboard could not be loaded</h1><p>Financial totals are unavailable. Reconnect or verify your sign-in.</p><button onClick={() => void retrySummary()}>Retry dashboard</button></div>;
  if (isLoading || !summary) {
    return (
      <div className="h-full flex items-center justify-center">
        <LoadingSpinner size={32} />
      </div>
    );
  }

  return (
    <div className="space-y-8 animate-in fade-in duration-500">
      {dueFailed && <p role="alert">The collection list could not be loaded. An empty list here does not prove there are no installments due.</p>}
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-foreground mb-2">{t('dashboard.title')}</h1>
        <p className="text-muted-foreground">{t('dashboard.subtitle')}</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 lg:gap-6">
        {!isAgent && (
          <KPICard 
            title={t('dashboard.totalOutstanding')} 
            value={formatCurrency(summary?.totalOutstanding || 0)} 
            icon={Banknote} 
            className="border-indigo-500/20 bg-indigo-500/5"
            valueClassName="text-indigo-600 dark:text-indigo-400"
          />
        )}
        <KPICard 
          title={t('dashboard.dueToday')} 
          value={formatCurrency(summary?.dueToday || 0)} 
          icon={Activity} 
        />
        <KPICard 
          title={t('dashboard.collectedToday')} 
          value={formatCurrency(summary?.collectedToday || 0)} 
          icon={TrendingUp} 
          className="border-emerald-500/20 bg-emerald-500/5"
          valueClassName="text-emerald-600 dark:text-emerald-400"
        />
        <KPICard 
          title={t('dashboard.dueFulfillment')}
          description={t('dashboard.dueFulfillmentDescription')}
          value={`${summary?.collectionEfficiency || 0}%`} 
          icon={TrendingUp} 
          className={`${(summary?.collectionEfficiency || 0) >= 80 ? 'border-emerald-500/20 bg-emerald-500/5' : (summary?.collectionEfficiency || 0) >= 50 ? 'border-amber-500/20 bg-amber-500/5' : 'border-rose-500/20 bg-rose-500/5'}`}
          valueClassName={`${(summary?.collectionEfficiency || 0) >= 80 ? 'text-emerald-600 dark:text-emerald-400' : (summary?.collectionEfficiency || 0) >= 50 ? 'text-amber-600 dark:text-amber-400' : 'text-rose-600 dark:text-rose-400'}`}
        />
        <KPICard 
          title="This Month" 
          value={formatCurrency(summary?.thisMonthCollection || 0)} 
          icon={Banknote} 
          className="border-violet-500/20 bg-violet-500/5"
          valueClassName="text-violet-600 dark:text-violet-400"
        />
        <KPICard 
          title={t('dashboard.activeLoans')} 
          value={summary?.activeLoans || 0} 
          icon={CreditCard} 
        />
        {!isAgent && (
          <>
            <KPICard 
              title={t('dashboard.overdueAccounts')} 
              value={summary?.overdueCount || 0} 
              icon={AlertCircle} 
              className="border-rose-500/20 bg-rose-500/5"
              valueClassName="text-rose-600 dark:text-rose-400"
            />
            <KPICard 
              title={t('dashboard.par30')} 
              value={`${((summary?.portfolioAtRisk30 || 0) * 100).toFixed(1)}%`} 
              icon={Users} 
            />
          </>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className={isOrgAdmin ? 'lg:col-span-2 space-y-4' : 'lg:col-span-3 space-y-4'}>
          <h3 className="text-lg font-medium text-foreground">{t('dashboard.todaysDueCollections')}</h3>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('dashboard.customer')}</TableHead>
                <TableHead>{t('dashboard.phone')}</TableHead>
                <TableHead>{t('dashboard.amount')}</TableHead>
                <TableHead>{t('dashboard.status')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {dueFailed ? <TableRow><TableCell colSpan={4}>Collection data unavailable.</TableCell></TableRow> : dueCollections.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={4} className="text-center text-muted-foreground py-8">
                    {t('dashboard.noDueCollections')}
                  </TableCell>
                </TableRow>
              ) : (
                dueCollections.slice(0, 5).map((loan: any) => {
                  const amountDue = loan.todayExpected || 0;
                  
                  let statusLabel = t('dashboard.pending');
                  let statusColor = 'text-amber-500';
                  
                  if (loan.visitedToday) {
                    statusLabel = t('dashboard.collected');
                    statusColor = 'text-emerald-500';
                  } else if (amountDue <= 0) {
                    statusLabel = t('dashboard.noDue');
                    statusColor = 'text-muted-foreground';
                  }

                  return (
                    <TableRow key={loan.loanId}>
                      <TableCell className="font-medium text-foreground">{loan.customer?.fullName}</TableCell>
                      <TableCell className="text-foreground">{loan.customer?.phone}</TableCell>
                      <TableCell>{formatCurrency(amountDue)}</TableCell>
                      <TableCell>
                        <Badge variant="outline" className={statusColor}>
                          {statusLabel}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>
        
        {isOrgAdmin && (
          <div className="space-y-4">
            <h3 className="text-lg font-medium text-foreground">{t('dashboard.recentActivity')}</h3>
            {activities.length > 0 ? (
              <div className="space-y-3">
                {activities.map((activity: any) => (
                  <div key={activity.id} className="glass rounded-xl p-3 flex flex-col gap-1 border border-border bg-card">
                    <div className="flex justify-between items-start gap-2">
                      <span title={activity.action} className="text-sm font-medium text-foreground">{formatAuditAction(activity.action)}</span>
                      <span className="text-xs text-muted-foreground shrink-0">{new Date(activity.createdAt).toLocaleDateString()}</span>
                    </div>
                    <span className="text-xs text-muted-foreground">{t('dashboard.entity')}: {formatAuditEntityType(activity.entityType)}</span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="glass rounded-xl p-4 text-center text-muted-foreground py-8">
                {t('dashboard.noRecentActivity')}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
