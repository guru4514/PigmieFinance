import { useNavigate, Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useCreateStaff, type StaffRole } from '../hooks/use-staff';
import {
  buildStaffCreatePayload,
  staffFormSchema,
  type StaffFormValues,
} from '../lib/staff-contract';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/shared/components/ui/card';
import { Button } from '@/shared/components/ui/button';
import { Input } from '@/shared/components/ui/input';
import { Label } from '@/shared/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/components/ui/select';
import { ArrowLeft, UserPlus } from 'lucide-react';
import { useBranches } from '@/features/branches/hooks/use-branches';
import { useAuth } from '@/shared/hooks/use-auth';
import { useTranslation } from 'react-i18next';

export function StaffFormPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const createStaff = useCreateStaff();
  const { user } = useAuth();
  const {
    data: branches = [],
    isLoading: branchesLoading,
    isError: branchesFailed,
    refetch: retryBranches,
  } = useBranches();

  const {
    register,
    handleSubmit,
    formState: { errors },
    setValue,
    watch,
  } = useForm<StaffFormValues>({
    resolver: zodResolver(staffFormSchema),
    defaultValues: {
      fullName: '',
      email: '',
      branchId: '',
    },
  });

  const selectedRole = watch('role');
  const selectedBranchId = watch('branchId') || 'none';

  const onSubmit = async (data: StaffFormValues) => {
    try {
      await createStaff.mutateAsync(buildStaffCreatePayload(data));
      navigate('/app/staff');
    } catch {
      console.error('Failed to save staff member.');
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="flex items-center gap-4">
        <Button variant="ghost" size="icon" className="hover:bg-muted" asChild>
          <Link to="/app/staff" aria-label="Back to staff">
            <ArrowLeft className="w-5 h-5 text-muted-foreground" />
          </Link>
        </Button>
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Add Staff Member</h1>
          <p className="text-sm text-muted-foreground">Provision a new user for your organization.</p>
        </div>
      </div>

      <Card className="border-border bg-card backdrop-blur-xl">
        <CardHeader>
          <CardTitle>Staff Details</CardTitle>
          <CardDescription>Enter the staff member's information and assign a role.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
            <p>
              Creating an account and delivering an invitation are separate steps. The result will tell you whether an invitation was requested.
            </p>
            {branchesFailed && (
              <p role="alert" className="text-sm text-destructive">
                Could not load branches.{' '}
                <Button type="button" variant="link" onClick={() => void retryBranches()}>
                  Retry branches
                </Button>
              </p>
            )}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-2">
                <Label htmlFor="fullName">{t('customers.fullName')}</Label>
                <Input
                  id="fullName"
                  {...register('fullName')}
                  className="bg-muted border-border"
                  placeholder="e.g. Jane Doe"
                />
                {errors.fullName && <p className="text-xs text-destructive">{errors.fullName.message}</p>}
              </div>

              <div className="space-y-2">
                <Label htmlFor="email">Email Address</Label>
                <Input
                  id="email"
                  type="email"
                  {...register('email')}
                  className="bg-muted border-border"
                  placeholder="e.g. jane@pigmie.com"
                />
                {errors.email && <p className="text-xs text-destructive">{errors.email.message}</p>}
              </div>

              <div className="space-y-2">
                <Label htmlFor="role">{t('staff.role')}</Label>
                <Select
                  value={selectedRole}
                  onValueChange={(val: StaffRole) =>
                    setValue('role', val, { shouldValidate: true })
                  }
                >
                  <SelectTrigger id="role" className="bg-muted border-border">
                    <SelectValue placeholder="Select role" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="org_admin">Org Admin</SelectItem>
                    <SelectItem value="branch_manager">Branch Manager</SelectItem>
                    <SelectItem value="agent">Agent</SelectItem>
                    <SelectItem value="accountant">Accountant</SelectItem>
                  </SelectContent>
                </Select>
                {errors.role && <p className="text-xs text-destructive">{errors.role.message}</p>}
              </div>

              {user?.userType === 'staff' && user.role === 'org_admin' && (
                <div className="space-y-2">
                  <Label htmlFor="staff-branch">
                    Assign to Branch{selectedRole === 'branch_manager' ? ' *' : ''}
                  </Label>
                  <Select
                    value={selectedBranchId}
                    disabled={branchesLoading || branchesFailed}
                    onValueChange={(val) =>
                      setValue('branchId', val === 'none' ? '' : val, {
                        shouldValidate: true,
                      })
                    }
                  >
                    <SelectTrigger id="staff-branch" className="bg-muted border-border">
                      <SelectValue
                        placeholder={
                          selectedRole === 'branch_manager'
                            ? 'Select branch (Required)'
                            : 'Select branch (Optional)'
                        }
                      />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">No Branch</SelectItem>
                      {branches.map((b) => (
                        <SelectItem key={b.id} value={b.id}>
                          {b.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {errors.branchId && (
                    <p role="alert" className="text-xs text-destructive">
                      {errors.branchId.message}
                    </p>
                  )}
                </div>
              )}
            </div>

            <div className="flex justify-end gap-4 pt-4 border-t border-border">
              <Button type="button" variant="ghost" asChild>
                <Link to="/app/staff">{t('nav.cancel')}</Link>
              </Button>
              <Button
                type="submit"
                disabled={createStaff.isPending || branchesLoading || branchesFailed}
                className="bg-primary hover:bg-primary/90 text-primary-foreground gap-2"
              >
                <UserPlus className="w-4 h-4" />
                {createStaff.isPending ? 'Adding...' : 'Add Staff Member'}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
