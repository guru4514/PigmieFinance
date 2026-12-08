import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/shared/lib/api-client';
import { extractApiErrorMessage } from '@/shared/lib/utils';
import { Card, CardContent } from '@/shared/components/ui/card';
import { Button } from '@/shared/components/ui/button';
import { Input } from '@/shared/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/shared/components/ui/table';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/shared/components/ui/dialog';
import { Badge } from '@/shared/components/ui/badge';
import { Plus, Edit2, CheckCircle, XCircle } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { toast } from 'sonner';
import { RoleGate } from '@/shared/components/auth/role-gate';
import { useTranslation } from 'react-i18next';
import { useBranches } from '../hooks/use-branches';
import { getBranchStaffCount, type Branch } from '../lib/branch-contract';
import { useAuth } from '@/shared/hooks/use-auth';

const branchSchema = z.object({
  name: z.string().trim().min(2, 'Name is required'),
  address: z.string().trim().min(5, 'Address is required'),
});

type BranchFormValues = z.infer<typeof branchSchema>;

export function BranchesPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingBranch, setEditingBranch] = useState<Branch | null>(null);
  const queryClient = useQueryClient();

  const { register, handleSubmit, reset, formState: { errors } } = useForm<BranchFormValues>({
    resolver: zodResolver(branchSchema),
  });

  const {
    data: branches = [],
    isLoading,
    isError,
    error,
    refetch,
  } = useBranches({
    includeInactive: user?.userType === 'staff' && user.role === 'org_admin',
  });

  const createMutation = useMutation({
    mutationFn: (data: BranchFormValues) => apiClient.post('/branches', data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['branches'] });
      toast.success('Branch created successfully');
      handleCloseDialog();
    },
    onError: (err: unknown) =>
      toast.error(extractApiErrorMessage(err, 'Failed to create branch')),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: Partial<BranchFormValues> & { isActive?: boolean } }) =>
      apiClient.patch(`/branches/${id}`, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['branches'] });
      toast.success('Branch updated successfully');
      handleCloseDialog();
    },
    onError: (err: unknown) =>
      toast.error(extractApiErrorMessage(err, 'Failed to update branch')),
  });

  const onSubmit = (data: BranchFormValues) => {
    if (editingBranch) {
      updateMutation.mutate({ id: editingBranch.id, data });
    } else {
      createMutation.mutate(data);
    }
  };

  const handleOpenDialog = (branch?: Branch) => {
    if (branch) {
      setEditingBranch(branch);
      reset({ name: branch.name, address: branch.address || '' });
    } else {
      setEditingBranch(null);
      reset({ name: '', address: '' });
    }
    setIsDialogOpen(true);
  };

  const handleCloseDialog = () => {
    setIsDialogOpen(false);
    setEditingBranch(null);
    reset();
  };

  const toggleActive = (branch: Branch) => {
    updateMutation.mutate({ id: branch.id, data: { isActive: !branch.isActive } });
  };

  return (
    <div className="p-6 space-y-6">
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">{t('branches.title')}</h1>
          <p className="text-muted-foreground">Manage your organization's branches</p>
        </div>
        <RoleGate allowedRoles={['org_admin']}>
          <Button onClick={() => handleOpenDialog()} className="gap-2">
            <Plus className="w-4 h-4" />
            Add Branch
          </Button>
        </RoleGate>
      </div>

      {isError && (
        <p role="alert" className="text-sm text-destructive flex items-center gap-2">
          <span>
            Could not load branches: {extractApiErrorMessage(error, 'Request failed.')}
          </span>
          <Button variant="link" className="h-auto p-0" onClick={() => void refetch()}>
            Retry
          </Button>
        </p>
      )}
      <Card className="glass border-border">
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow className="border-border hover:bg-transparent">
                <TableHead>{t('staff.name')}</TableHead>
                <TableHead>{t('branches.address')}</TableHead>
                <TableHead>Staff Count</TableHead>
                <TableHead>{t('branches.status')}</TableHead>
                <TableHead className="text-right">{t('loans.actions')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={5} className="text-center py-8 text-muted-foreground">
                    Loading branches...
                  </TableCell>
                </TableRow>
              ) : isError ? (
                <TableRow>
                  <TableCell colSpan={5} className="text-center py-8 text-muted-foreground">
                    Branch data is unavailable.
                  </TableCell>
                </TableRow>
              ) : branches.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="text-center py-8 text-muted-foreground">
                    No branches found.
                  </TableCell>
                </TableRow>
              ) : (
                branches.map((branch) => (
                  <TableRow key={branch.id} className="border-border hover:bg-muted">
                    <TableCell className="font-medium">{branch.name}</TableCell>
                    <TableCell>{branch.address || '—'}</TableCell>
                    <TableCell>{getBranchStaffCount(branch)}</TableCell>
                    <TableCell>
                      <Badge
                        variant={branch.isActive ? 'default' : 'secondary'}
                        className={branch.isActive ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400' : ''}
                      >
                        {branch.isActive ? 'Active' : 'Inactive'}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-2">
                        <RoleGate allowedRoles={['org_admin']}>
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={`Edit ${branch.name}`}
                            onClick={() => handleOpenDialog(branch)}
                          >
                            <Edit2 className="w-4 h-4 text-muted-foreground" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            disabled={updateMutation.isPending}
                            aria-label={branch.isActive ? `Deactivate ${branch.name}` : `Activate ${branch.name}`}
                            onClick={() => toggleActive(branch)}
                          >
                            {branch.isActive ? (
                              <XCircle className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                            ) : (
                              <CheckCircle className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                            )}
                          </Button>
                        </RoleGate>
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent className="glass border-border">
          <DialogHeader>
            <DialogTitle>{editingBranch ? 'Edit Branch' : 'Add New Branch'}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4 pt-4">
            <div className="space-y-2">
              <label htmlFor="branch-name" className="text-sm font-medium">
                Branch Name
              </label>
              <Input
                id="branch-name"
                {...register('name')}
                placeholder="e.g. Main Branch"
                className="bg-muted/50 border-border"
              />
              {errors.name && <p className="text-sm text-destructive">{errors.name.message}</p>}
            </div>
            <div className="space-y-2">
              <label htmlFor="branch-address" className="text-sm font-medium">
                {t('branches.address')}
              </label>
              <Input
                id="branch-address"
                {...register('address')}
                placeholder="Full address"
                className="bg-muted/50 border-border"
              />
              {errors.address && <p className="text-sm text-destructive">{errors.address.message}</p>}
            </div>
            <div className="flex justify-end gap-3 pt-4">
              <Button type="button" variant="ghost" onClick={handleCloseDialog}>
                Cancel
              </Button>
              <Button type="submit" disabled={createMutation.isPending || updateMutation.isPending}>
                {editingBranch ? 'Save Changes' : 'Create Branch'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
