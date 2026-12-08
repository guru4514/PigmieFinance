import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { useCreateCustomer, useCustomer, useUpdateCustomer } from '../hooks/use-customers';
import { useStaff } from '@/features/staff/hooks/use-staff';
import { useBranches } from '@/features/branches/hooks/use-branches';
import { useAuth } from '@/shared/hooks/use-auth';
import { extractApiErrorMessage } from '@/shared/lib/utils';
import { Card, CardHeader, CardTitle, CardContent } from '@/shared/components/ui/card';
import { Input } from '@/shared/components/ui/input';
import { Button } from '@/shared/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/components/ui/select';
import { AlertCircle, ArrowLeft, Save, User, Shield, Users } from 'lucide-react';
import { LoadingSpinner } from '@/shared/components/ui/loading-spinner';
import { useNavigate, Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

const ID_PROOF_TYPES = [
  'aadhaar',
  'pan',
  'voter_id',
  'passport',
  'driving_license',
  'other',
] as const;

function normalizeIndianPhone(value: string): string {
  const compact = value.trim().replace(/[\s-]+/g, '');
  const match = /^(?:\+?91)?([6-9]\d{9})$/.exec(compact);
  return match ? match[1] : compact;
}

function isValidIndianPhone(value: string): boolean {
  const compact = value.trim().replace(/[\s-]+/g, '');
  return /^(?:\+?91)?[6-9]\d{9}$/.test(compact);
}

const customerSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name is required'),
  email: z.string().trim().email('Invalid email address').optional().or(z.literal('')),
  phone: z
    .string()
    .trim()
    .refine(isValidIndianPhone, 'Enter a valid 10-digit Indian phone number (optional +91)'),
  address: z.string().optional(),
  dateOfBirth: z.string().optional(),
  gender: z.string().optional(),
  idProofType: z.enum(ID_PROOF_TYPES).optional(),
  idProofNumber: z.string().optional(),
  guarantorName: z.string().optional(),
  guarantorPhone: z
    .string()
    .trim()
    .refine((val) => val === '' || isValidIndianPhone(val), 'Enter a valid 10-digit Indian phone number (optional +91)')
    .optional(),
  assignedAgentId: z.string().optional(),
  branchId: z.string().optional(),
});

type CustomerFormValues = z.infer<typeof customerSchema>;

function resolveOptionalString(
  raw: string | undefined,
  previousValue: unknown,
  isEditMode: boolean,
): string | null | undefined {
  const trimmed = raw?.trim() ?? '';
  if (trimmed) return trimmed;
  if (isEditMode && previousValue) return null;
  return undefined;
}

export const CustomerFormPage = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();
  const isEditMode = !!id;

  const createCustomer = useCreateCustomer();
  const updateCustomer = useUpdateCustomer();
  const {
    data: customerRes,
    isLoading: isLoadingCustomer,
    isError: isCustomerError,
    error: customerLoadError,
    refetch: refetchCustomer,
  } = useCustomer(id || '');
  const customer = customerRes?.data ?? customerRes;

  const { user } = useAuth();
  const userRole = user?.userType === 'staff' ? user.role : undefined;
  const canAssignStaff = userRole === 'org_admin' || userRole === 'branch_manager';

  const { data: agentsRes } = useStaff(
    { role: 'agent', limit: 100 },
    { enabled: canAssignStaff },
  );
  const agents = agentsRes?.data || [];
  const { data: branches = [], isError: branchesFailed } = useBranches();

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
    setValue,
    watch,
  } = useForm<CustomerFormValues>({
    resolver: zodResolver(customerSchema),
    defaultValues: {
      fullName: '',
      email: '',
      phone: '',
      address: '',
      dateOfBirth: '',
      gender: '',
      idProofType: undefined,
      idProofNumber: '',
      guarantorName: '',
      guarantorPhone: '',
      assignedAgentId: '',
      branchId: '',
    },
  });

  useEffect(() => {
    if (isEditMode && customer) {
      reset({
        fullName: customer.fullName || '',
        email: customer.email || '',
        phone: customer.phone || '',
        address: customer.address || '',
        dateOfBirth: customer.dateOfBirth ? String(customer.dateOfBirth).split('T')[0] : '',
        gender: customer.gender || '',
        idProofType: customer.idProofType || undefined,
        idProofNumber: customer.idProofNumber || '',
        guarantorName: customer.guarantorName || '',
        guarantorPhone: customer.guarantorPhone || '',
        assignedAgentId: customer.assignedAgentId || '',
        branchId: customer.branchId || '',
      });
    }
  }, [isEditMode, customer, reset]);

  const onSubmit = async (data: CustomerFormValues) => {
    try {
      const normalizedGuarantorPhone = data.guarantorPhone?.trim()
        ? normalizeIndianPhone(data.guarantorPhone)
        : '';

      const payload: Record<string, unknown> = {
        fullName: data.fullName.trim(),
        phone: normalizeIndianPhone(data.phone),
        email: resolveOptionalString(data.email, customer?.email, isEditMode),
        address: resolveOptionalString(data.address, customer?.address, isEditMode),
        dateOfBirth: resolveOptionalString(data.dateOfBirth, customer?.dateOfBirth, isEditMode),
        gender: resolveOptionalString(data.gender, customer?.gender, isEditMode),
        idProofType: data.idProofType
          ? data.idProofType
          : isEditMode && customer?.idProofType
            ? null
            : undefined,
        idProofNumber: resolveOptionalString(data.idProofNumber, customer?.idProofNumber, isEditMode),
        guarantorName: resolveOptionalString(
          data.guarantorName,
          customer?.guarantorName,
          isEditMode,
        ),
        guarantorPhone: resolveOptionalString(
          normalizedGuarantorPhone,
          customer?.guarantorPhone,
          isEditMode,
        ),
      };

      if (canAssignStaff) {
        payload.assignedAgentId = resolveOptionalString(
          data.assignedAgentId,
          customer?.assignedAgentId,
          isEditMode,
        );
      }
      if (userRole === 'org_admin') {
        payload.branchId = resolveOptionalString(
          data.branchId,
          customer?.branchId,
          isEditMode,
        );
      }

      if (isEditMode && id) {
        await updateCustomer.mutateAsync({ id, data: payload as any });
        navigate(`/app/customers/${id}`);
      } else {
        await createCustomer.mutateAsync(payload as any);
        navigate('/app/customers');
      }
    } catch {
      // Error toast is surfaced by useCreateCustomer / useUpdateCustomer.
    }
  };

  const isPending = createCustomer.isPending || updateCustomer.isPending;

  if (isEditMode && isLoadingCustomer) {
    return (
      <div className="flex h-[calc(100vh-4rem)] items-center justify-center">
        <LoadingSpinner className="h-8 w-8 text-primary" />
      </div>
    );
  }

  if (isEditMode && (isCustomerError || !customer)) {
    return (
      <div className="p-6 max-w-3xl mx-auto">
        <div
          role="alert"
          className="rounded-lg border border-destructive/40 bg-destructive/10 p-8 text-center space-y-4"
        >
          <AlertCircle className="w-8 h-8 text-destructive mx-auto" />
          <p className="text-sm font-medium text-destructive">
            {isCustomerError
              ? extractApiErrorMessage(customerLoadError, 'Failed to load customer details.')
              : 'Customer not found.'}
          </p>
          <div className="flex justify-center gap-3">
            {isCustomerError && (
              <Button variant="outline" size="sm" onClick={() => void refetchCustomer()}>
                Retry
              </Button>
            )}
            <Button variant="ghost" size="sm" asChild>
              <Link to="/app/customers">Back to Customers</Link>
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 p-6 max-w-3xl mx-auto">
      <div className="flex items-center gap-4">
        <Button
          variant="ghost"
          size="icon"
          className="text-muted-foreground hover:text-foreground hover:bg-muted"
          asChild
        >
          <Link to={isEditMode ? `/app/customers/${id}` : '/app/customers'} aria-label="Back to customers">
            <ArrowLeft className="w-5 h-5" />
          </Link>
        </Button>
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-foreground">
            {isEditMode ? 'Edit Customer' : 'Add New Customer'}
          </h1>
          <p className="text-muted-foreground mt-1">
            {isEditMode
              ? 'Update customer details.'
              : 'Enter customer details to register them in the system.'}
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
        {branchesFailed && (
          <p role="alert" className="text-destructive">
            Could not load branches. Reload or reconnect before saving; this is not an empty branch list.
          </p>
        )}

        {/* Personal Information */}
        <Card className="bg-card border-border">
          <CardHeader className="flex flex-row items-center gap-2 pb-4">
            <User className="w-5 h-5 text-primary" />
            <CardTitle className="text-xl text-foreground">Personal Information</CardTitle>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="space-y-2">
              <label htmlFor="customer-full-name" className="text-sm font-medium text-foreground/80">
                Full Name *
              </label>
              <Input
                id="customer-full-name"
                {...register('fullName')}
                className="bg-muted border-border text-foreground"
                placeholder="e.g. Raju Kumar"
              />
              {errors.fullName && (
                <p className="text-sm text-destructive">{errors.fullName.message}</p>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-2">
                <label htmlFor="customer-phone" className="text-sm font-medium text-foreground/80">
                  Phone Number *
                </label>
                <Input
                  id="customer-phone"
                  {...register('phone')}
                  className="bg-muted border-border text-foreground"
                  placeholder="+91 9876543210"
                />
                {errors.phone && (
                  <p className="text-sm text-destructive">{errors.phone.message}</p>
                )}
              </div>
              <div className="space-y-2">
                <label htmlFor="customer-email" className="text-sm font-medium text-foreground/80">
                  Email Address (Optional)
                </label>
                <Input
                  id="customer-email"
                  {...register('email')}
                  type="email"
                  className="bg-muted border-border text-foreground"
                  placeholder="john.doe@example.com"
                />
                {errors.email && (
                  <p className="text-sm text-destructive">{errors.email.message}</p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-2">
                <label htmlFor="customer-dob" className="text-sm font-medium text-foreground/80">
                  Date of Birth
                </label>
                <Input
                  id="customer-dob"
                  {...register('dateOfBirth')}
                  type="date"
                  className="bg-muted border-border text-foreground"
                />
              </div>
              <div className="space-y-2">
                <label htmlFor="customer-gender" className="text-sm font-medium text-foreground/80">
                  Gender
                </label>
                <Select
                  value={watch('gender') || '_none_'}
                  onValueChange={(val) => setValue('gender', val === '_none_' ? '' : val)}
                >
                  <SelectTrigger id="customer-gender" className="bg-muted border-border">
                    <SelectValue placeholder="Select gender" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="_none_">Not specified</SelectItem>
                    <SelectItem value="male">Male</SelectItem>
                    <SelectItem value="female">Female</SelectItem>
                    <SelectItem value="other">Other</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-2">
              <label htmlFor="customer-address" className="text-sm font-medium text-foreground/80">
                {t('branches.address')}
              </label>
              <Input
                id="customer-address"
                {...register('address')}
                className="bg-muted border-border text-foreground"
                placeholder="123 Main St, City"
              />
            </div>
          </CardContent>
        </Card>

        {/* KYC / ID Proof */}
        <Card className="bg-card border-border">
          <CardHeader className="flex flex-row items-center gap-2 pb-4">
            <Shield className="w-5 h-5 text-primary" />
            <CardTitle className="text-xl text-foreground">Identity Verification (KYC)</CardTitle>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-2">
                <label htmlFor="customer-id-proof-type" className="text-sm font-medium text-foreground/80">
                  ID Proof Type
                </label>
                <Select
                  value={watch('idProofType') || '_none_'}
                  onValueChange={(val) =>
                    setValue(
                      'idProofType',
                      val === '_none_' ? undefined : (val as CustomerFormValues['idProofType']),
                    )
                  }
                >
                  <SelectTrigger id="customer-id-proof-type" className="bg-muted border-border">
                    <SelectValue placeholder="Select ID type" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="_none_">Not specified</SelectItem>
                    <SelectItem value="aadhaar">Aadhaar Card</SelectItem>
                    <SelectItem value="pan">PAN Card</SelectItem>
                    <SelectItem value="voter_id">Voter ID</SelectItem>
                    <SelectItem value="passport">Passport</SelectItem>
                    <SelectItem value="driving_license">Driving License</SelectItem>
                    <SelectItem value="other">Other</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <label htmlFor="customer-id-proof-number" className="text-sm font-medium text-foreground/80">
                  ID Proof Number
                </label>
                <Input
                  id="customer-id-proof-number"
                  {...register('idProofNumber')}
                  className="bg-muted border-border text-foreground"
                  placeholder="e.g. XXXX XXXX 1234"
                />
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Guarantor Information */}
        <Card className="bg-card border-border">
          <CardHeader className="flex flex-row items-center gap-2 pb-4">
            <Users className="w-5 h-5 text-primary" />
            <CardTitle className="text-xl text-foreground">Guarantor Information</CardTitle>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-2">
                <label htmlFor="customer-guarantor-name" className="text-sm font-medium text-foreground/80">
                  Guarantor Name
                </label>
                <Input
                  id="customer-guarantor-name"
                  {...register('guarantorName')}
                  className="bg-muted border-border text-foreground"
                  placeholder="Guarantor's full name"
                />
              </div>
              <div className="space-y-2">
                <label htmlFor="customer-guarantor-phone" className="text-sm font-medium text-foreground/80">
                  Guarantor Phone
                </label>
                <Input
                  id="customer-guarantor-phone"
                  {...register('guarantorPhone')}
                  className="bg-muted border-border text-foreground"
                  placeholder="+91 9876543210"
                />
                {errors.guarantorPhone && (
                  <p className="text-sm text-destructive">{errors.guarantorPhone.message}</p>
                )}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Agent & Branch Assignment */}
        {canAssignStaff && (
          <Card className="bg-card border-border">
            <CardHeader className="flex flex-row items-center gap-2 pb-4">
              <Users className="w-5 h-5 text-primary" />
              <CardTitle className="text-xl text-foreground">Assignment</CardTitle>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {userRole === 'org_admin' && (
                  <div className="space-y-2">
                    <label htmlFor="customer-branch" className="text-sm font-medium text-foreground/80">
                      Branch
                    </label>
                    <Select
                      value={watch('branchId') || '_none_'}
                      onValueChange={(val) => setValue('branchId', val === '_none_' ? '' : val)}
                    >
                      <SelectTrigger id="customer-branch" className="bg-muted border-border">
                        <SelectValue placeholder="Select Branch (Optional)" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="_none_">No Branch</SelectItem>
                        {branches.map((b) => (
                          <SelectItem key={b.id} value={b.id}>
                            {b.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}
                <div className="space-y-2">
                  <label htmlFor="customer-agent" className="text-sm font-medium text-foreground/80">
                    Assign Agent
                  </label>
                  <Select
                    value={watch('assignedAgentId') || '_none_'}
                    onValueChange={(val) =>
                      setValue('assignedAgentId', val === '_none_' ? '' : val)
                    }
                  >
                    <SelectTrigger id="customer-agent" className="bg-muted border-border">
                      <SelectValue placeholder="Select Agent (Optional)" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="_none_">Unassigned</SelectItem>
                      {agents.map((a: any) => (
                        <SelectItem key={a.id} value={a.id}>
                          {a.fullName} {a.employeeCode ? `- ${a.employeeCode}` : ''}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Actions */}
        <div className="flex justify-end gap-3">
          <Button
            type="button"
            variant="ghost"
            className="text-muted-foreground hover:text-foreground hover:bg-muted"
            asChild
          >
            <Link to={isEditMode ? `/app/customers/${id}` : '/app/customers'}>Cancel</Link>
          </Button>
          <Button
            type="submit"
            disabled={isPending || branchesFailed}
            className="bg-primary hover:bg-primary/90 text-primary-foreground gap-2"
          >
            {isPending ? <LoadingSpinner className="w-4 h-4" /> : <Save className="w-4 h-4" />}
            {isEditMode ? 'Update Customer' : 'Save Customer'}
          </Button>
        </div>
      </form>
    </div>
  );
};
