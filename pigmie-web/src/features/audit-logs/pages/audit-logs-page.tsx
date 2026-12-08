import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ShieldAlert, AlertCircle } from 'lucide-react';
import { apiClient } from '@/shared/lib/api-client';
import { extractApiErrorMessage } from '@/shared/lib/utils';
import { useTranslation } from 'react-i18next';
import { formatAuditAction, formatAuditEntityType } from '@/shared/lib/format-audit';
import { Button } from '@/shared/components/ui/button';
import {
  AUDIT_ACTION_OPTIONS,
  AUDIT_ENTITY_TYPE_OPTIONS,
  AUDIT_PAGE_SIZE,
  buildAuditLogQueryParams,
  resolveAuditTotalPages,
} from '../lib/audit-log-filters';

interface AuditLogEntry {
  id: string;
  createdAt?: string | null;
  actorStaff?: { fullName?: string | null } | null;
  action?: string | null;
  entityType?: string | null;
  oldValue?: unknown;
  newValue?: unknown;
}

export function AuditLogsPage() {
  const { t } = useTranslation();
  const [actionFilter, setActionFilter] = useState('');
  const [entityTypeFilter, setEntityTypeFilter] = useState('');
  const [page, setPage] = useState(1);

  const queryParams = buildAuditLogQueryParams({
    action: actionFilter,
    entityType: entityTypeFilter,
    page,
    limit: AUDIT_PAGE_SIZE,
  });

  const { data, isLoading, isFetching, isError, error, refetch } = useQuery({
    queryKey: ['audit-logs', queryParams],
    queryFn: async ({ signal }) => {
      const response = await apiClient.get('/audit-logs', {
        params: queryParams,
        signal,
      });
      return response.data;
    },
  });

  const logs: AuditLogEntry[] = data?.data || [];
  const totalPages = resolveAuditTotalPages(data?.meta);
  const totalCount =
    typeof data?.meta?.total === 'number' ? data.meta.total : logs.length;

  const formatJson = (val: unknown) => {
    if (val === null || val === undefined) return '-';
    if (typeof val === 'object') {
      return (
        <pre className="text-xs max-w-[220px] whitespace-pre-wrap break-words overflow-auto bg-muted/50 p-2 rounded">
          {JSON.stringify(val, null, 2)}
        </pre>
      );
    }
    return String(val);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
          <ShieldAlert className="w-6 h-6 text-indigo-600 dark:text-indigo-400" />
          Audit Logs
        </h1>
      </div>

      <div className="glass p-4 rounded-xl space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label htmlFor="audit-action-filter" className="text-sm font-medium text-foreground/80">
              {t('audit.action')}
            </label>
            <select
              id="audit-action-filter"
              value={actionFilter}
              onChange={(e) => {
                setActionFilter(e.target.value);
                setPage(1);
              }}
              className="w-full h-10 px-3 py-2 bg-muted/50 border border-border rounded-lg text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
            >
              <option value="">All Actions</option>
              {AUDIT_ACTION_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="audit-entity-filter" className="text-sm font-medium text-foreground/80">
              Entity Type
            </label>
            <select
              id="audit-entity-filter"
              value={entityTypeFilter}
              onChange={(e) => {
                setEntityTypeFilter(e.target.value);
                setPage(1);
              }}
              className="w-full h-10 px-3 py-2 bg-muted/50 border border-border rounded-lg text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
            >
              <option value="">All Entity Types</option>
              {AUDIT_ENTITY_TYPE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {isError ? (
          <div
            role="alert"
            className="p-6 rounded-lg border border-destructive/40 bg-destructive/10 text-center space-y-3"
          >
            <AlertCircle className="w-8 h-8 text-destructive mx-auto" />
            <p className="text-sm font-medium text-destructive">
              {extractApiErrorMessage(error, 'Failed to load audit logs.')}
            </p>
            <Button variant="outline" size="sm" onClick={() => void refetch()}>
              Retry
            </Button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-muted-foreground bg-muted/50">
                <tr>
                  <th className="px-4 py-3 rounded-tl-lg">{t('nav.date')}</th>
                  <th className="px-4 py-3">Actor</th>
                  <th className="px-4 py-3">{t('audit.action')}</th>
                  <th className="px-4 py-3">Entity Type</th>
                  <th className="px-4 py-3">Old Value</th>
                  <th className="px-4 py-3 rounded-tr-lg">New Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {isLoading ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">
                      Loading logs...
                    </td>
                  </tr>
                ) : logs.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">
                      No audit logs found.
                    </td>
                  </tr>
                ) : (
                  logs.map((log) => (
                    <tr key={log.id} className="hover:bg-muted/60 transition-colors">
                      <td className="px-4 py-3 text-foreground/80 whitespace-nowrap">
                        {log.createdAt ? new Date(log.createdAt).toLocaleString() : '—'}
                      </td>
                      <td className="px-4 py-3 text-foreground/80">
                        {log.actorStaff?.fullName || 'System'}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          title={log.action || undefined}
                          className="inline-flex items-center px-2 py-1 rounded-md text-xs font-medium bg-indigo-500/10 text-indigo-700 dark:text-indigo-400 border border-indigo-500/20"
                        >
                          {formatAuditAction(log.action)}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">
                        {formatAuditEntityType(log.entityType)}
                      </td>
                      <td className="px-4 py-3">{formatJson(log.oldValue)}</td>
                      <td className="px-4 py-3">{formatJson(log.newValue)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        <div className="flex flex-col sm:flex-row justify-between items-center gap-3 px-4 py-3 bg-muted/50 border-t border-border rounded-b-lg">
          <span className="text-sm text-muted-foreground">
            Page {page} of {totalPages} ({totalCount} total)
          </span>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page <= 1 || isFetching}
            >
              Previous
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={page >= totalPages || isFetching}
            >
              Next
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
