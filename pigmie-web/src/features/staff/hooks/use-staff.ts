import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/shared/lib/api-client';

export type StaffRole = 'org_admin' | 'branch_manager' | 'agent' | 'accountant';
export type StaffStatus = 'active' | 'inactive' | 'suspended';

export interface StaffMember {
  id: string;
  fullName: string;
  email: string;
  role: StaffRole;
  status?: StaffStatus;
  isActive?: boolean;
  joinedAt?: string;
  createdAt?: string;
  branchId?: string | null;
}

export const useStaff = (params?: Record<string, any>) => {
  return useQuery({
    queryKey: ['staff', params],
    queryFn: () => apiClient.get('/staff', { params }).then(r => r.data),
  });
};

import { toast } from 'sonner';

export const useCreateStaff = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: Partial<StaffMember>) => 
      apiClient.post('/staff', data).then(r => r.data),
    onSuccess: (result: { invitation?: { status?: string; reason?: string } }) => {
      queryClient.invalidateQueries({ queryKey: ['staff'] });
      if (result.invitation?.status === 'not_sent') toast.warning(result.invitation.reason === 'staging_delivery_suppressed' ? 'Staff account created. No invitation was sent because staging delivery is disabled. Open Account Setup on the existing staff member; do not create it again.' : 'Staff account created. Open Account Setup on the existing staff member to review and request their invitation. No email has been sent yet.');
      else if (result.invitation?.status === 'requested') toast.success('Staff account created; invitation requested. Delivery is not yet confirmed.');
      else toast.info('Staff account created. Invitation delivery has not been confirmed.');
    },
    onError: (error: any) => toast.error((error?.response?.data?.error?.message || (error?.response?.data?.error?.message || error?.response?.data?.message)) || 'Failed to create staff member')
  });
};

export const useUpdateStaff = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: Partial<StaffMember> }) => 
      apiClient.patch(`/staff/${id}`, data).then(r => r.data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['staff'] });
      toast.success('Staff member updated successfully');
    },
    onError: (error: any) => toast.error((error?.response?.data?.error?.message || (error?.response?.data?.error?.message || error?.response?.data?.message)) || 'Failed to update staff member')
  });
};

export const useDeleteStaff = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiClient.delete(`/staff/${id}`).then(r => r.data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['staff'] });
      toast.success('Staff member deleted successfully');
    },
    onError: (error: any) => toast.error((error?.response?.data?.error?.message || (error?.response?.data?.error?.message || error?.response?.data?.message)) || 'Failed to delete staff member')
  });
};
