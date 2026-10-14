import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/shared/lib/api-client';
import axios from 'axios';
import { indianBusinessDate, type CreateLoanInput } from '../utils/loan-preview';

export type LoanStatus = 'pending_approval' | 'approved' | 'active' | 'closed' | 'defaulted' | 'written_off' | 'rejected';

export interface Loan {
  id: string;
  customerId: string;
  loanProductId: string;
  principalAmount: number;
  tenure: number;
  status: LoanStatus;
  outstandingBalance: number | string;
  interestRateAnnual: number | string;
  startDate?: string;
  endDate?: string;
  nextPaymentDate?: string;
  nextPaymentAmount?: number;
  customer?: {
    fullName: string;
    phone?: string;
    phoneNumber?: string;
  };
  loanProduct?: {
    interestRateAnnual: number;
  };
  amount?: number; // fallback
  collections?: Array<{
    id: string;
    amount: number;
    collectionDate?: string;
    collectedAt?: string;
    collectionMethod?: string;
    receiptNumber?: string;
    status?: string;
    notes?: string;
    collectedBy?: {
      id: string;
      fullName: string;
    };
  }>;
}

export const useLoans = (params?: any) => {
  return useQuery({
    queryKey: ['loans', params],
    queryFn: () => apiClient.get('/loans', { params }).then(r => r.data),
  });
};

export const useLoanDetails = (id: string) => {
  return useQuery({
    queryKey: ['loans', id],
    queryFn: () => apiClient.get(`/loans/${id}`).then(r => r.data),
    enabled: !!id,
  });
};

export const useLoan = useLoanDetails;

import { toast } from 'sonner';

export const useCreateLoan = (expectedAuthUserId?: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: CreateLoanInput) => apiClient.post('/loans', data, { expectedAuthUserId }).then(r => r.data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['loans'] });
      toast.success('Loan created successfully');
    },
    onError: (error: unknown) => {
      const rejected = axios.isAxiosError(error) && error.response && error.response.status < 500;
      toast.error(rejected ? 'Loan submission was rejected. Review the application.' : 'Loan creation could not be confirmed. Check the loan list before trying again.');
    }
  });
};

export const useApproveLoan = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiClient.post(`/loans/${id}/approve`).then(r => r.data),
    onSuccess: (_, id) => {
      queryClient.invalidateQueries({ queryKey: ['loans'] });
      queryClient.invalidateQueries({ queryKey: ['loans', id] });
      queryClient.invalidateQueries({ queryKey: ['reports', 'dashboard-summary'] });
      queryClient.invalidateQueries({ queryKey: ['reports', 'portfolio-at-risk'] });
      toast.success('Loan approved');
    },
    onError: (error: any) => toast.error((error?.response?.data?.error?.message || (error?.response?.data?.error?.message || error?.response?.data?.message)) || 'Failed to approve loan')
  });
};

export const useRejectLoan = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) => apiClient.post(`/loans/${id}/reject`, { reason }).then(r => r.data),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ['loans'] });
      queryClient.invalidateQueries({ queryKey: ['loans', variables.id] });
      queryClient.invalidateQueries({ queryKey: ['reports', 'dashboard-summary'] });
      queryClient.invalidateQueries({ queryKey: ['reports', 'portfolio-at-risk'] });
      toast.success('Loan rejected');
    },
    onError: (error: any) => toast.error((error?.response?.data?.error?.message || (error?.response?.data?.error?.message || error?.response?.data?.message)) || 'Failed to reject loan')
  });
};

export const useDisburseLoan = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiClient.post(`/loans/${id}/disburse`, { startDate: indianBusinessDate() }).then(r => r.data),
    onSuccess: (_, id) => {
      queryClient.invalidateQueries({ queryKey: ['loans'] });
      queryClient.invalidateQueries({ queryKey: ['loans', id] });
      queryClient.invalidateQueries({ queryKey: ['reports', 'dashboard-summary'] });
      queryClient.invalidateQueries({ queryKey: ['reports', 'portfolio-at-risk'] });
      toast.success('Loan disbursed successfully');
    },
    onError: (error: any) => toast.error((error?.response?.data?.error?.message || (error?.response?.data?.error?.message || error?.response?.data?.message)) || 'Failed to disburse loan')
  });
};

export const useCloseLoan = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiClient.post(`/loans/${id}/close`).then(r => r.data),
    onSuccess: (_, id) => {
      queryClient.invalidateQueries({ queryKey: ['loans'] });
      queryClient.invalidateQueries({ queryKey: ['loans', id] });
      queryClient.invalidateQueries({ queryKey: ['reports', 'dashboard-summary'] });
      queryClient.invalidateQueries({ queryKey: ['reports', 'portfolio-at-risk'] });
      toast.success('Loan closed');
    },
    onError: (error: any) => toast.error((error?.response?.data?.error?.message || (error?.response?.data?.error?.message || error?.response?.data?.message)) || 'Failed to close loan')
  });
};

export const useWriteOffLoan = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) => apiClient.post(`/loans/${id}/write-off`, { reason }).then(r => r.data),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ['loans'] });
      queryClient.invalidateQueries({ queryKey: ['loans', variables.id] });
      queryClient.invalidateQueries({ queryKey: ['reports', 'dashboard-summary'] });
      queryClient.invalidateQueries({ queryKey: ['reports', 'portfolio-at-risk'] });
      toast.success('Loan written off');
    },
    onError: (error: any) => toast.error((error?.response?.data?.error?.message || (error?.response?.data?.error?.message || error?.response?.data?.message)) || 'Failed to write off loan')
  });
};

export const useMarkDefaultLoan = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiClient.post(`/loans/${id}/mark-default`).then(r => r.data),
    onSuccess: (_, id) => {
      queryClient.invalidateQueries({ queryKey: ['loans'] });
      queryClient.invalidateQueries({ queryKey: ['loans', id] });
      queryClient.invalidateQueries({ queryKey: ['reports', 'dashboard-summary'] });
      queryClient.invalidateQueries({ queryKey: ['reports', 'portfolio-at-risk'] });
      toast.success('Loan marked as default');
    },
    onError: (error: any) => toast.error((error?.response?.data?.error?.message || (error?.response?.data?.error?.message || error?.response?.data?.message)) || 'Failed to mark loan as default')
  });
};

export const useLoanSchedule = (loanId: string) => {
  return useQuery({
    queryKey: ['loans', loanId, 'schedule'],
    queryFn: () => apiClient.get(`/loans/${loanId}/schedule`).then(r => r.data),
    enabled: !!loanId,
  });
};

export const useRestructureLoan = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string, data: { fromInstallmentNumber: number; newTenure: number; reason?: string } }) => 
      apiClient.loans.restructureLoan(id, data),
    onSuccess: (_, { id }) => {
      queryClient.invalidateQueries({ queryKey: ['loans'] });
      queryClient.invalidateQueries({ queryKey: ['loans', id] });
      queryClient.invalidateQueries({ queryKey: ['reports', 'dashboard-summary'] });
      queryClient.invalidateQueries({ queryKey: ['reports', 'portfolio-at-risk'] });
      toast.success('Loan restructured successfully');
    },
    onError: (error: any) => toast.error((error?.response?.data?.error?.message || (error?.response?.data?.error?.message || error?.response?.data?.message)) || 'Failed to restructure loan')
  });
};

export const usePreClosureDetails = (loanId: string, enabled: boolean = false) => {
  return useQuery({
    queryKey: ['loans', loanId, 'pre-closure'],
    queryFn: () => apiClient.get(`/loans/${loanId}/pre-closure`).then(r => r.data),
    enabled: enabled && !!loanId,
  });
};

export const usePreCloseLoan = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, preClosureAmount }: { id: string, preClosureAmount: number }) => 
      apiClient.post(`/loans/${id}/close`, { preClosureAmount }).then(r => r.data),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ['loans'] });
      queryClient.invalidateQueries({ queryKey: ['loans', variables.id] });
      toast.success('Loan pre-closed successfully');
    },
    onError: (error: any) => toast.error((error?.response?.data?.error?.message || (error?.response?.data?.error?.message || error?.response?.data?.message)) || 'Failed to pre-close loan')
  });
};
