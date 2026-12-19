import { useQuery, useMutation } from '@tanstack/react-query';
import { apiClient } from '../../../shared/lib/api-client';
import { agentPerformanceSchema, collectionEfficiencySchema, portfolioRiskSchema } from '../utils/report-contracts';
import { toast } from 'sonner';

export type ReportTab = 'par' | 'collections' | 'agents';

export type ExportReportTarget =
  | 'par'
  | 'efficiency'
  | 'agents'
  | 'customers'
  | 'loans'
  | 'collections'
  | 'schedule';

export const DATA_EXPORT_TARGETS: ReadonlyArray<{
  target: Extract<ExportReportTarget, 'customers' | 'loans' | 'collections' | 'schedule'>;
  label: string;
  description: string;
}> = [
  {
    target: 'customers',
    label: 'Customers CSV',
    description: 'Safe customer directory and contact import columns',
  },
  {
    target: 'loans',
    label: 'Loans CSV',
    description: 'Loan terms, totals, balances, and expected end dates',
  },
  {
    target: 'collections',
    label: 'Collections CSV',
    description: 'Recorded payment transactions and receipt numbers',
  },
  {
    target: 'schedule',
    label: 'Schedule CSV',
    description: 'Installment due dates, due amounts, and paid amounts',
  },
];

/** Map the active Reports UI tab to its backend export target without colliding with raw collections CSV. */
export function resolveReportTabExportTarget(tab: ReportTab): ExportReportTarget {
  return tab === 'collections' ? 'efficiency' : tab;
}

/** Build the backend export URL and download filename for any supported report or dataset export target. */
export function buildReportExportRequest(
  target: ExportReportTarget,
  date = new Date().toISOString().split('T')[0],
) {
  return {
    url: `/reports/export?type=${target}&format=csv`,
    filename: `${target}-export-${date}.csv`,
  };
}

export const usePortfolioAtRisk = () => {
  return useQuery({
    queryKey: ['reports', 'portfolio-at-risk'],
    queryFn: () => apiClient.get('/reports/portfolio-at-risk').then(r => {
      return portfolioRiskSchema.parse(r.data);
    }),
  });
};

export const useCollectionEfficiency = (dateFrom?: string, dateTo?: string) => {
  return useQuery({
    queryKey: ['reports', 'collection-efficiency', dateFrom, dateTo],
    queryFn: () => {
      const params = new URLSearchParams();
      if (dateFrom) params.append('dateFrom', dateFrom);
      if (dateTo) params.append('dateTo', dateTo);
      return apiClient.get(`/reports/collection-efficiency?${params.toString()}`).then(r => {
        return collectionEfficiencySchema.parse(r.data).data;
      });
    },
  });
};

export const useAgentPerformance = () => {
  return useQuery({
    queryKey: ['reports', 'agent-performance'],
    queryFn: () => apiClient.get('/reports/agent-performance').then(r => {
      return agentPerformanceSchema.parse(r.data).data;
    }),
  });
};

export const useExportReport = () => {
  return useMutation({
    mutationFn: async (target: ExportReportTarget) => {
      const { url } = buildReportExportRequest(target);
      const response = await apiClient.get(url, {
        responseType: 'blob'
      });
      return response.data;
    },
    onError: () => toast.error('Could not export the report. Please retry.'),
    onSuccess: (blob, target) => {
      const { filename } = buildReportExportRequest(target);
      // Create a link to download the blob
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => window.URL.revokeObjectURL(url), 1000);
    },
  });
};
