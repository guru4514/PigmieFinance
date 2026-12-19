import { useId, useState } from 'react';
import { useStaff, useUpdateStaff, useDeleteStaff, StaffMember, StaffRole, StaffStatus } from '../hooks/use-staff';
import { canSaveStaffBranchRole } from '../lib/staff-contract';
import { extractApiErrorMessage } from '@/shared/lib/utils';
import { Card, CardHeader, CardTitle, CardContent } from '@/shared/components/ui/card';
import { Button } from '@/shared/components/ui/button';
import { Table, TableHeader, TableRow, TableHead, TableBody, TableCell } from '@/shared/components/ui/table';
import { Badge } from '@/shared/components/ui/badge';
import { LoadingSpinner } from '@/shared/components/ui/loading-spinner';
import { Plus, MoreVertical, Shield, User, Users, Calculator, Edit, PowerOff, Trash } from 'lucide-react';
import { Link } from 'react-router-dom';
import { EmptyState } from '@/shared/components/ui/empty-state';
import { RoleGate } from '@/shared/components/auth/role-gate';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from '@/shared/components/ui/dropdown-menu';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from '@/shared/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/components/ui/select';
import { Input } from '@/shared/components/ui/input';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/shared/hooks/use-auth';
import { useBranches } from '@/features/branches/hooks/use-branches';
import { AccountSetup } from '../components/account-setup';

const roleIcons: Record<string, React.ElementType> = {
  org_admin: Shield,
  branch_manager: Users,
  agent: User,
  accountant: Calculator,
};

const statusColors: Record<StaffStatus, 'default' | 'secondary' | 'destructive' | 'outline'> = {
  active: 'default',
  inactive: 'secondary',
  suspended: 'destructive',
};

const STAFF_PAGE_SIZE = 20;

function StaffRowActions({ member }: { member: StaffMember }) {
  const { t } = useTranslation();
  const baseId = useId();
  const roleSelectId = `${baseId}-role`;
  const roleBranchSelectId = `${baseId}-role-branch`;
  const profileNameId = `${baseId}-fullName`;
  const profileEmailId = `${baseId}-email`;
  const profileBranchSelectId = `${baseId}-profile-branch`;

  const updateStaff = useUpdateStaff();
  const deleteStaff = useDeleteStaff();
  const { data: branches = [], isLoading: branchesLoading, isError: branchesFailed } = useBranches();
  const [selectedBranch, setSelectedBranch] = useState(member.branchId ?? 'none');

  const [isEditRoleOpen, setIsEditRoleOpen] = useState(false);
  const [isAccountSetupOpen, setIsAccountSetupOpen] = useState(false);
  const [selectedRole, setSelectedRole] = useState<StaffRole>(member.role);

  const [isEditProfileOpen, setIsEditProfileOpen] = useState(false);
  const [confirmAction, setConfirmAction] = useState<'deactivate' | 'remove' | null>(null);
  const [profileForm, setProfileForm] = useState({ fullName: member.fullName, email: member.email || '' });

  const roleNeedsBranch = !canSaveStaffBranchRole(selectedRole, selectedBranch);
  const profileNeedsBranch = !canSaveStaffBranchRole(member.role, selectedBranch);

  const handleUpdateProfile = () => {
    if (profileNeedsBranch || !profileForm.fullName.trim()) return;
    updateStaff.mutate(
      {
        id: member.id,
        data: {
          fullName: profileForm.fullName.trim(),
          branchId: selectedBranch === 'none' ? null : selectedBranch,
        },
      },
      { onSuccess: () => setIsEditProfileOpen(false) },
    );
  };

  const handleDeactivate = () => {
    setConfirmAction('deactivate');
  };

  const handleDelete = () => {
    setConfirmAction('remove');
  };

  const handleConfirmAction = () => {
    if (confirmAction === 'deactivate') {
      updateStaff.mutate(
        { id: member.id, data: { isActive: false } },
        { onSettled: () => setConfirmAction(null) },
      );
    } else if (confirmAction === 'remove') {
      deleteStaff.mutate(member.id, { onSettled: () => setConfirmAction(null) });
    }
  };

  const handleUpdateRole = () => {
    if (roleNeedsBranch) return;
    updateStaff.mutate(
      {
        id: member.id,
        data: {
          role: selectedRole,
          branchId: selectedBranch === 'none' ? null : selectedBranch,
        },
      },
      { onSuccess: () => setIsEditRoleOpen(false) },
    );
  };

  return (
    <>
      <RoleGate allowedRoles={['org_admin']}>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              aria-label={`Manage ${member.fullName}`}
              variant="ghost"
              size="icon"
              className="h-8 w-8 hover:bg-muted"
            >
              <MoreVertical className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={() => setIsAccountSetupOpen(true)} disabled={!member.isActive}>
              <Shield className="mr-2 h-4 w-4" />Account Setup
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => {
                setProfileForm({ fullName: member.fullName, email: member.email || '' });
                setSelectedBranch(member.branchId ?? 'none');
                setIsEditProfileOpen(true);
              }}
            >
              <User className="mr-2 h-4 w-4" />
              Edit Profile
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => {
                setSelectedRole(member.role);
                setSelectedBranch(member.branchId ?? 'none');
                setIsEditRoleOpen(true);
              }}
            >
              <Edit className="mr-2 h-4 w-4" />
              Edit Role
            </DropdownMenuItem>
            {(member.status === 'active' || member.isActive) && (
              <DropdownMenuItem onClick={handleDeactivate}>
                <PowerOff className="mr-2 h-4 w-4" />
                Deactivate
              </DropdownMenuItem>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={handleDelete}
              className="text-destructive focus:text-destructive focus:bg-destructive/10"
            >
              <Trash className="mr-2 h-4 w-4" />
              Remove Access
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </RoleGate>

      <Dialog open={isAccountSetupOpen} onOpenChange={setIsAccountSetupOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Account Setup for {member.fullName}</DialogTitle>
          </DialogHeader>
          {isAccountSetupOpen && <AccountSetup key={member.id} id={member.id} />}
        </DialogContent>
      </Dialog>

      <Dialog open={isEditRoleOpen} onOpenChange={setIsEditRoleOpen}>
        <DialogContent className="sm:max-w-[425px] bg-card border-border text-foreground">
          <DialogHeader>
            <DialogTitle>Edit Role for {member.fullName}</DialogTitle>
          </DialogHeader>
          <div className="py-4 space-y-4">
            <div className="space-y-2">
              <label htmlFor={roleSelectId} className="text-sm font-medium text-foreground/80">
                Select Role
              </label>
              <Select value={selectedRole} onValueChange={(v) => setSelectedRole(v as StaffRole)}>
                <SelectTrigger id={roleSelectId} className="w-full bg-card border-border text-foreground">
                  <SelectValue placeholder="Select a role" />
                </SelectTrigger>
                <SelectContent className="bg-card border-border text-foreground">
                  <SelectItem value="org_admin">Organization Admin</SelectItem>
                  <SelectItem value="branch_manager">Branch Manager</SelectItem>
                  <SelectItem value="agent">Agent</SelectItem>
                  <SelectItem value="accountant">Accountant</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <label htmlFor={roleBranchSelectId} className="text-sm font-medium text-foreground/80">
                Assign to Branch
              </label>
              <Select
                value={selectedBranch}
                disabled={branchesLoading || branchesFailed}
                onValueChange={setSelectedBranch}
              >
                <SelectTrigger id={roleBranchSelectId}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">No Branch</SelectItem>
                  {branches.map((branch) => (
                    <SelectItem key={branch.id} value={branch.id}>
                      {branch.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {roleNeedsBranch && (
                <p role="alert" className="text-xs text-destructive">
                  Branch managers must be assigned to a branch.
                </p>
              )}
            </div>
            {branchesFailed && (
              <p role="alert" className="text-xs text-destructive">
                Could not load branches. Reconnect before saving.
              </p>
            )}
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setIsEditRoleOpen(false)}>
              {t('nav.cancel')}
            </Button>
            <Button
              onClick={handleUpdateRole}
              disabled={
                updateStaff.isPending || branchesLoading || branchesFailed || roleNeedsBranch
              }
              className="bg-primary hover:bg-primary/90 text-primary-foreground"
            >
              {updateStaff.isPending ? <LoadingSpinner className="h-4 w-4" /> : 'Save Changes'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={isEditProfileOpen} onOpenChange={setIsEditProfileOpen}>
        <DialogContent className="sm:max-w-[425px] bg-card border-border text-foreground">
          <DialogHeader>
            <DialogTitle>Edit Profile for {member.fullName}</DialogTitle>
          </DialogHeader>
          <div className="py-4 space-y-4">
            <div className="space-y-2">
              <label htmlFor={profileNameId} className="text-sm font-medium text-foreground/80">
                {t('customers.fullName')}
              </label>
              <Input
                id={profileNameId}
                value={profileForm.fullName}
                onChange={(e) => setProfileForm({ ...profileForm, fullName: e.target.value })}
                className="bg-card border-border text-foreground"
              />
            </div>
            <div className="space-y-2">
              <label htmlFor={profileEmailId} className="text-sm font-medium text-foreground/80">
                {t('staff.email')}
              </label>
              <Input
                id={profileEmailId}
                type="email"
                value={profileForm.email}
                readOnly
                className="bg-card border-border text-foreground"
              />
              <p className="text-sm text-muted-foreground">
                Sign-in email changes require controlled account recovery; this form changes the profile and branch only.
              </p>
            </div>
            <div className="space-y-2">
              <label htmlFor={profileBranchSelectId} className="text-sm font-medium text-foreground/80">
                Assign to Branch
              </label>
              <Select
                value={selectedBranch}
                disabled={branchesLoading || branchesFailed}
                onValueChange={setSelectedBranch}
              >
                <SelectTrigger id={profileBranchSelectId}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">No Branch</SelectItem>
                  {branches.map((branch) => (
                    <SelectItem key={branch.id} value={branch.id}>
                      {branch.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {profileNeedsBranch && (
                <p role="alert" className="text-xs text-destructive">
                  Branch managers must remain assigned to a branch.
                </p>
              )}
            </div>
            {branchesFailed && (
              <p role="alert" className="text-xs text-destructive">
                Could not load branches. Reconnect before saving.
              </p>
            )}
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setIsEditProfileOpen(false)}>
              {t('nav.cancel')}
            </Button>
            <Button
              onClick={handleUpdateProfile}
              disabled={
                updateStaff.isPending ||
                branchesLoading ||
                branchesFailed ||
                profileNeedsBranch ||
                !profileForm.fullName.trim()
              }
              className="bg-primary hover:bg-primary/90 text-primary-foreground"
            >
              {updateStaff.isPending ? <LoadingSpinner className="h-4 w-4" /> : 'Save Changes'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={confirmAction !== null}
        onOpenChange={(open) => {
          if (!open && !updateStaff.isPending && !deleteStaff.isPending) {
            setConfirmAction(null);
          }
        }}
      >
        <DialogContent className="sm:max-w-[425px] bg-card border-border text-foreground">
          <DialogHeader>
            <DialogTitle>
              {confirmAction === 'deactivate' ? 'Deactivate Staff Member' : 'Remove Staff Access'}
            </DialogTitle>
            <DialogDescription>
              {confirmAction === 'deactivate'
                ? `Are you sure you want to deactivate ${member.fullName}?`
                : `Remove access for ${member.fullName}? The staff record and its history will be retained.`}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setConfirmAction(null)}
              disabled={updateStaff.isPending || deleteStaff.isPending}
            >
              {t('nav.cancel')}
            </Button>
            <Button
              variant="destructive"
              onClick={handleConfirmAction}
              disabled={updateStaff.isPending || deleteStaff.isPending}
            >
              {updateStaff.isPending || deleteStaff.isPending ? (
                <LoadingSpinner className="h-4 w-4" />
              ) : confirmAction === 'deactivate' ? (
                'Deactivate'
              ) : (
                'Remove Access'
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function StaffPage() {
  const { user } = useAuth();
  const canManageStaff = user?.userType === 'staff' && user.role === 'org_admin';
  const { t } = useTranslation();
  const [page, setPage] = useState(1);

  const {
    data: staffResponse,
    isLoading,
    isFetching,
    error,
    refetch,
  } = useStaff({ page, limit: STAFF_PAGE_SIZE });

  const staff: StaffMember[] = staffResponse?.data || [];
  const totalPages = Math.max(1, Number(staffResponse?.meta?.totalPages) || 1);
  const totalCount =
    typeof staffResponse?.meta?.total === 'number'
      ? staffResponse.meta.total
      : staff.length;

  if (isLoading) {
    return (
      <div className="flex h-[calc(100vh-4rem)] items-center justify-center">
        <LoadingSpinner className="h-8 w-8 text-primary" />
      </div>
    );
  }

  if (error) {
    return (
      <div
        role="alert"
        className="flex flex-col gap-3 h-[calc(100vh-4rem)] items-center justify-center text-destructive"
      >
        <p>Error loading staff: {extractApiErrorMessage(error, 'Failed to load staff directory.')}</p>
        <Button variant="outline" size="sm" onClick={() => void refetch()}>
          Retry
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-foreground">{t('staff.title')}</h1>
          <p className="text-muted-foreground mt-2">
            Manage your organization's staff members and their roles.
          </p>
        </div>
        <RoleGate allowedRoles={['org_admin']}>
          <Button className="shrink-0 gap-2" asChild>
            <Link to="/app/staff/new">
              <Plus className="h-4 w-4" />
              Add Staff Member
            </Link>
          </Button>
        </RoleGate>
      </div>

      <Card className="border-border bg-card backdrop-blur-xl">
        <CardHeader>
          <CardTitle>All Staff Members</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {staff.length === 0 ? (
            <EmptyState
              icon={Users}
              title="No staff members yet"
              description={
                canManageStaff
                  ? 'Add your first staff member to start managing your organization.'
                  : 'No staff members are available in your branch.'
              }
              actionLabel={canManageStaff ? 'Add Staff Member' : undefined}
              actionHref={canManageStaff ? '/app/staff/new' : undefined}
            />
          ) : (
            <>
              <div className="rounded-md border border-border overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="border-border hover:bg-muted">
                      <TableHead>{t('staff.name')}</TableHead>
                      <TableHead>{t('staff.role')}</TableHead>
                      <TableHead>{t('branches.status')}</TableHead>
                      <TableHead>Joined</TableHead>
                      <TableHead className="w-[50px]"></TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {staff.map((member) => {
                      const RoleIcon = roleIcons[member.role] || User;
                      return (
                        <TableRow key={member.id} className="border-border hover:bg-muted">
                          <TableCell className="font-medium">
                            <div className="flex flex-col">
                              <span>{member.fullName}</span>
                              <span className="text-xs text-muted-foreground">{member.email}</span>
                            </div>
                          </TableCell>
                          <TableCell>
                            <div className="flex items-center gap-2">
                              <RoleIcon className="h-4 w-4 text-muted-foreground" />
                              <span className="capitalize">{member.role.replace('_', ' ')}</span>
                            </div>
                          </TableCell>
                          <TableCell>
                            <Badge
                              variant={statusColors[member.status || (member.isActive ? 'active' : 'inactive')]}
                              className="capitalize"
                            >
                              {member.status || (member.isActive ? 'active' : 'inactive')}
                            </Badge>
                          </TableCell>
                          <TableCell>
                            {member.createdAt || member.joinedAt
                              ? new Date((member.createdAt ?? member.joinedAt)!).toLocaleDateString('en-IN')
                              : '—'}
                          </TableCell>
                          <TableCell>
                            <StaffRowActions member={member} />
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>

              <div className="flex flex-col sm:flex-row justify-between items-center gap-3 pt-2">
                <span className="text-sm text-muted-foreground">
                  Page {page} of {totalPages} ({totalCount} total)
                </span>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={page <= 1 || isFetching}
                    onClick={() => setPage((prev) => Math.max(1, prev - 1))}
                  >
                    Previous
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={page >= totalPages || isFetching}
                    onClick={() => setPage((prev) => Math.min(totalPages, prev + 1))}
                  >
                    Next
                  </Button>
                </div>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
