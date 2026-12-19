import { useQuery } from '@tanstack/react-query';
import { apiClient } from '@/shared/lib/api-client';
import {
  buildPortalDashboardSummary,
  buildPortalLoanSummary,
  portalCollectionsSchema,
  portalLoanSchema,
  portalLoansSchema,
  portalMeSchema,
  portalScheduleSchema,
} from '../lib/portal-contracts';

export const usePortalDashboard = () => {
  return useQuery({
    queryKey: ['portal', 'dashboard'],
    queryFn: async () => {
      const [meRes, loansRes] = await Promise.all([
        apiClient.get('/portal/me'),
        apiClient.get('/portal/loans'),
      ]);
      const me = portalMeSchema.parse(meRes.data);
      const loans = portalLoansSchema.parse(loansRes.data);
      const summary = buildPortalDashboardSummary(loans);
      return { me, loans, summary };
    },
  });
};

export const usePortalLoanDetails = (loanId: string) => {
  return useQuery({
    queryKey: ['portal', 'loan', loanId],
    queryFn: async () => {
      const [loanRes, scheduleRes, collectionsRes] = await Promise.all([
        apiClient.get(`/portal/loans/${encodeURIComponent(loanId)}`),
        apiClient.get(`/portal/loans/${encodeURIComponent(loanId)}/schedule`),
        apiClient.get(`/portal/loans/${encodeURIComponent(loanId)}/collections`),
      ]);
      const loan = portalLoanSchema.parse(loanRes.data);
      const schedule = portalScheduleSchema.parse(scheduleRes.data);
      const collections = portalCollectionsSchema.parse(collectionsRes.data);
      const summary = buildPortalLoanSummary(loan, schedule, collections);
      return { loan, schedule, collections, summary };
    },
    enabled: !!loanId,
  });
};
