import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { toast } from 'sonner';
import { apiClient } from '@/shared/lib/api-client';
import {
  buildLoanProductUpdatePayload,
  loanProductListResponseSchema,
  type LoanProduct,
  type LoanProductFrequency,
  type LoanProductInterestType,
  type LoanProductLateFeeType,
  type LoanProductUpdatePayload,
} from '../lib/loan-product-contract';

export type { LoanProduct };

export interface CreateLoanProductInput {
  name: string;
  interestType: LoanProductInterestType;
  interestRateAnnual: number;
  collectionFrequency: LoanProductFrequency;
  minAmount: number;
  maxAmount: number;
  minTenure: number;
  maxTenure: number;
  lateFeeType?: LoanProductLateFeeType;
  lateFeeValue?: number;
  processingFee?: number;
}

function extractMutationError(error: unknown, fallback: string): string {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data as
      | { error?: { message?: string }; message?: string }
      | undefined;
    return data?.error?.message || data?.message || fallback;
  }
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return fallback;
}

export interface LoanProductQueryParams {
  page?: number;
  limit?: number;
  search?: string;
  isActive?: boolean;
}

export const useLoanProducts = (params?: LoanProductQueryParams) => {
  return useQuery({
    queryKey: ['loan-products', params],
    queryFn: async () => {
      const response = await apiClient.get('/loan-products', { params });
      return loanProductListResponseSchema.parse(response.data);
    },
  });
};

export const useCreateLoanProduct = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: CreateLoanProductInput) =>
      apiClient.post('/loan-products', data).then((r) => r.data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['loan-products'] });
      toast.success('Loan product created successfully');
    },
    onError: (error: unknown) =>
      toast.error(extractMutationError(error, 'Failed to create loan product')),
  });
};

export const useUpdateLoanProduct = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: LoanProductUpdatePayload }) => {
      const payload = buildLoanProductUpdatePayload(data);
      return apiClient.patch(`/loan-products/${id}`, payload).then((r) => r.data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['loan-products'] });
      toast.success('Loan product updated successfully');
    },
    onError: (error: unknown) =>
      toast.error(extractMutationError(error, 'Failed to update loan product')),
  });
};

export const useDeleteLoanProduct = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiClient.delete(`/loan-products/${id}`).then((r) => r.data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['loan-products'] });
      toast.success('Loan product deleted successfully');
    },
    onError: (error: unknown) =>
      toast.error(extractMutationError(error, 'Failed to delete loan product')),
  });
};
