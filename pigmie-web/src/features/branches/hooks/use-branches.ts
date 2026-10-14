import { useQuery } from '@tanstack/react-query';
import { apiClient } from '@/shared/lib/api-client';
import { branchesSchema } from '../lib/branch-contract';

export const useBranches = (params?: { includeInactive?: boolean }) => {
  return useQuery({
    queryKey: ['branches', params],
    queryFn: () => apiClient.get('/branches', { params }).then(res => branchesSchema.parse(res.data)),
  });
};
