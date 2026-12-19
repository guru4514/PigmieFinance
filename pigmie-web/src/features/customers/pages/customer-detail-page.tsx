import React, { useState } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { useCustomer, useDeleteCustomer, useCustomerLoans } from '../hooks/use-customers';
const formatCurrency = (amount: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(amount);
import { Card, CardHeader, CardTitle, CardContent } from '@/shared/components/ui/card';
import { Button } from '@/shared/components/ui/button';
import { Badge } from '@/shared/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/shared/components/ui/table';
import { LoadingSpinner } from '@/shared/components/ui/loading-spinner';
import { ArrowLeft, User, FileText, CreditCard, Mail, Phone, Calendar, MapPin, Download } from 'lucide-react';
import { CustomerDocuments } from '../components/customer-documents';
import { RoleGate } from '@/shared/components/auth/role-gate';
import { apiClient } from '@/shared/lib/api-client';
import { extractApiErrorMessage } from '@/shared/lib/utils';
import { useQueryClient, useMutation } from '@tanstack/react-query';
import { SmsDialog } from '../components/sms-dialog';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/shared/components/ui/dialog';
import { useAuth } from '@/shared/hooks/use-auth';
import { LoanStatusBadge } from '@/features/loans/components/loan-status-badge';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

export const CustomerDetailPage = () => {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const deleteCustomerMutation = useDeleteCustomer();
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);

  const handleDeleteCustomer = () => {
    deleteCustomerMutation.mutate(id!, {
      onSuccess: () => navigate('/app/customers')
    });
  };

  const { data: customerRes, isLoading, isError, refetch } = useCustomer(id || '');
  const { data: loansRes } = useCustomerLoans(id || '');
  const customer = customerRes?.data || customerRes; // handle wrapped response or direct
  const loans = loansRes?.data || loansRes || [];
  const totalOutstanding = loans.reduce((sum: number, l: any) => sum + Number(l.outstandingBalance || 0), 0);
  const [activeTab, setActiveTab] = useState<'profile' | 'loans' | 'documents'>('profile');
  const [isDownloading, setIsDownloading] = useState(false);
  const [kycStatusInput, setKycStatusInput] = useState<string>('');

  const queryClient = useQueryClient();
  const updateKycMutation = useMutation({
    mutationFn: (status: string) => apiClient.customers.updateKycStatus(id!, status),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['customers'] });
      queryClient.invalidateQueries({ queryKey: ['customers', id] });
      toast.success('KYC Status updated successfully');
    },
    onError: (err: unknown) => {
      toast.error(extractApiErrorMessage(err, 'Failed to update KYC Status'));
    },
  });

  React.useEffect(() => {
    if (customer?.kycStatus) {
      setKycStatusInput(customer.kycStatus);
    }
  }, [customer?.kycStatus]);

  const handleDownloadPassbook = async () => {
    if (!id) return;
    try {
      setIsDownloading(true);
      const blob = await apiClient.customers.downloadPassbook(id);
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `passbook-${customer.fullName.replace(/\s+/g, '_')}.pdf`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => window.URL.revokeObjectURL(url), 1000);
    } catch {
      console.error('Failed to download passbook.');
      toast.error('Failed to download passbook. Please try again.');
    } finally {
      setIsDownloading(false);
    }
  };

  if (isLoading) return <div className="flex justify-center p-8"><LoadingSpinner className="w-8 h-8 text-primary" /></div>;
  if (isError) return (
    <div className="flex flex-col items-center justify-center min-h-[400px] text-muted-foreground">
      <p className="text-lg">Failed to load customer details</p>
      <Button variant="outline" onClick={() => refetch()} className="mt-4">Retry</Button>
    </div>
  );
  if (!customer) return (
    <div className="flex flex-col items-center justify-center min-h-[400px] text-muted-foreground">
      <p className="text-lg">Customer not found</p>
      <Button variant="outline" className="mt-4" asChild>
        <Link to="/app/customers">Back to Customers</Link>
      </Button>
    </div>
  );

  return (
    <div className="space-y-6 p-2 sm:p-6 max-w-6xl mx-auto">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <Button variant="ghost" size="icon" className="shrink-0 text-muted-foreground hover:text-foreground hover:bg-muted" asChild>
            <Link to="/app/customers" aria-label="Back to customers">
              <ArrowLeft className="w-5 h-5" />
            </Link>
          </Button>
          <div className="min-w-0">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground flex flex-wrap items-center gap-2">
              <span className="truncate">{customer.fullName}</span>
              <Badge 
                variant={customer.isActive ? 'default' : 'secondary'}
                className={customer.isActive ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/20' : 'bg-muted text-muted-foreground'}
              >
                {customer.isActive ? 'Active' : 'Inactive'}
              </Badge>
              <Badge 
                variant="outline"
                className={`whitespace-nowrap ${
                  customer.kycStatus === 'verified' ? 'border-emerald-500 text-emerald-700 dark:text-emerald-400' :
                  customer.kycStatus === 'rejected' ? 'border-red-500 text-red-700 dark:text-red-400' :
                  customer.kycStatus === 'submitted' ? 'border-amber-500 text-amber-700 dark:text-amber-400' :
                  'border-border text-muted-foreground'
                }`}
              >
                KYC: {customer.kycStatus?.replace('_', ' ').toUpperCase()}
              </Badge>
            </h1>
            <p className="text-muted-foreground mt-1 break-all">Customer ID: {customer.id}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <RoleGate allowedRoles={['org_admin', 'branch_manager']}>
            <SmsDialog customerName={customer.fullName} customerPhone={customer.phone} />
          </RoleGate>
          <Button 
            variant="outline" 
            className="border-border text-foreground/80 hover:bg-muted hover:text-foreground"
            onClick={handleDownloadPassbook}
            disabled={isDownloading}
          >
            {isDownloading ? (
              <LoadingSpinner className="w-4 h-4 mr-2" />
            ) : (
              <Download className="w-4 h-4 mr-2" />
            )}
            Download Passbook
          </Button>
          <RoleGate allowedRoles={['org_admin', 'branch_manager', 'agent']}>
            <Button variant="outline" className="border-border text-foreground/80 hover:bg-muted hover:text-foreground" asChild>
              <Link to={`/app/customers/${customer.id}/edit`}>
                Edit Profile
              </Link>
            </Button>
          </RoleGate>
          {user?.userType === 'staff' && user.role === 'org_admin' && (
            <Button variant="destructive" onClick={() => setIsDeleteDialogOpen(true)}>
              Delete Customer
            </Button>
          )}
        </div>

      </div>

      <div className="flex border-b border-border">
        <button
          onClick={() => setActiveTab('profile')}
          className={`px-6 py-3 text-sm font-medium border-b-2 transition-colors ${
            activeTab === 'profile' ? 'border-primary text-primary' : 'border-transparent text-muted-foreground hover:text-foreground hover:border-border'
          }`}
        >
          <div className="flex items-center gap-2"><User className="w-4 h-4" /> Profile</div>
        </button>
        <button
          onClick={() => setActiveTab('loans')}
          className={`px-6 py-3 text-sm font-medium border-b-2 transition-colors ${
            activeTab === 'loans' ? 'border-primary text-primary' : 'border-transparent text-muted-foreground hover:text-foreground hover:border-border'
          }`}
        >
          <div className="flex items-center gap-2"><CreditCard className="w-4 h-4" /> Loans</div>
        </button>
        <button
          onClick={() => setActiveTab('documents')}
          className={`px-6 py-3 text-sm font-medium border-b-2 transition-colors ${
            activeTab === 'documents' ? 'border-primary text-primary' : 'border-transparent text-muted-foreground hover:text-foreground hover:border-border'
          }`}
        >
          <div className="flex items-center gap-2"><FileText className="w-4 h-4" /> Documents</div>
        </button>
      </div>

      <div className="mt-6">
        {activeTab === 'profile' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <Card className="bg-card border-border">
              <CardHeader>
                <CardTitle className="text-lg text-foreground">Contact Information</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex items-center gap-3 text-foreground/80">
                  <Mail className="w-5 h-5 text-muted-foreground" />
                  <span>{customer.email || 'N/A'}</span>
                </div>
                <div className="flex items-center gap-3 text-foreground/80">
                  <Phone className="w-5 h-5 text-muted-foreground" />
                  <span>{customer.phone}</span>
                </div>
                <div className="flex items-center gap-3 text-foreground/80">
                  <MapPin className="w-5 h-5 text-muted-foreground" />
                  <span>{customer.address || 'N/A'}</span>
                </div>
                <div className="flex items-center gap-3 text-foreground/80">
                  <Calendar className="w-5 h-5 text-muted-foreground" />
                  <span>Joined {customer.createdAt ? new Date(customer.createdAt).toLocaleDateString() : 'N/A'}</span>
                </div>
                {customer.assignedAgent && (
                  <div className="flex items-center gap-3 text-foreground/80">
                    <User className="w-5 h-5 text-muted-foreground" />
                    <span>Agent: <span className="font-medium text-primary">{customer.assignedAgent.fullName}</span></span>
                  </div>
                )}
                {customer.branch && (
                  <div className="flex items-center gap-3 text-foreground/80">
                    <MapPin className="w-5 h-5 text-muted-foreground" />
                    <span>Branch: <span className="font-medium text-primary">{customer.branch.name}</span></span>
                  </div>
                )}
              </CardContent>
            </Card>
            
            <Card className="bg-card border-border">
              <CardHeader>
                <CardTitle className="text-lg text-foreground">Financial Summary</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  <div className="flex justify-between py-2 border-b border-border/50">
                    <span className="text-muted-foreground">Total Loans</span>
                    <span className="text-foreground font-medium">{loans.length}</span>
                  </div>
                  <div className="flex justify-between py-2 border-b border-border/50">
                    <span className="text-muted-foreground">Outstanding Balance</span>
                    <span className="text-foreground font-medium">{formatCurrency(totalOutstanding)}</span>
                  </div>
                  <div className="flex justify-between py-2">
                    <span className="text-muted-foreground">Credit Score</span>
                    <span className="text-emerald-700 dark:text-emerald-400 font-medium">N/A</span>
                  </div>
                </div>
              </CardContent>
            </Card>

            <RoleGate allowedRoles={['org_admin', 'branch_manager']}>
              <Card className="bg-card border-border">
                <CardHeader>
                  <CardTitle className="text-lg text-foreground"> {t('customers.kycStatus')} </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="space-y-4">
                    <p className="text-muted-foreground text-sm">Update the customer's KYC verification status.</p>
                    <div className="flex gap-2">
                      <select 
                        aria-label="KYC status"
                        className="flex-1 bg-muted border border-border text-foreground rounded-md px-3 py-2 text-sm"
                        value={kycStatusInput}
                        onChange={(e) => setKycStatusInput(e.target.value)}
                      >
                        <option value="not_submitted">Not Submitted</option>
                        <option value="submitted">Submitted</option>
                        <option value="verified">Verified</option>
                        <option value="rejected">Rejected</option>
                      </select>
                      <Button 
                        onClick={() => updateKycMutation.mutate(kycStatusInput)}
                        disabled={updateKycMutation.isPending || kycStatusInput === customer.kycStatus}
                      >
                        {updateKycMutation.isPending ? 'Saving...' : 'Save'}
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </RoleGate>
          </div>
        )}

        {activeTab === 'loans' && (
          <Card className="bg-card border-border">
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle>Loan History</CardTitle>
              <RoleGate allowedRoles={['org_admin', 'branch_manager', 'agent']}>
                <Button variant="outline" size="sm" className="border-border" asChild>
                  <Link to="/app/loans/new">Issue New Loan</Link>
                </Button>
              </RoleGate>
            </CardHeader>
            <CardContent>
              {loans.length === 0 ? (
                <div className="p-12 text-center text-muted-foreground">
                  <CreditCard className="w-12 h-12 mx-auto mb-4 opacity-50" />
                  <p>No active loans found for this customer.</p>
                </div>
              ) : (
                <div className="rounded-md border border-border overflow-x-auto">
                  <Table>
                    <TableHeader className="bg-muted">
                      <TableRow className="border-border">
                        <TableHead className="text-muted-foreground">Loan ID</TableHead>
                        <TableHead className="text-muted-foreground text-right">Amount</TableHead>
                        <TableHead className="text-muted-foreground text-right">Balance</TableHead>
                        <TableHead className="text-muted-foreground">Status</TableHead>
                        <TableHead className="text-muted-foreground text-right">Action</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {loans.map((loan: any) => (
                        <TableRow key={loan.id} className="border-border">
                          <TableCell className="font-medium text-foreground">{loan.loanCode || loan.id.split('-')[0]}</TableCell>
                          <TableCell className="text-right text-foreground">{formatCurrency(loan.principalAmount)}</TableCell>
                          <TableCell className="text-right font-medium text-foreground">{formatCurrency(loan.outstandingBalance)}</TableCell>
                          <TableCell>
                            <LoanStatusBadge status={loan.status} />
                          </TableCell>
                          <TableCell className="text-right">
                            <Link to={`/app/loans/${loan.id}`} className="text-primary hover:underline text-sm font-medium">View</Link>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        )}

        {activeTab === 'documents' && (
          <CustomerDocuments customerId={customer.id} />
        )}
      </div>

      <Dialog open={isDeleteDialogOpen} onOpenChange={setIsDeleteDialogOpen}>
        <DialogContent className="sm:max-w-[425px]">
          <DialogHeader>
            <DialogTitle>Delete Customer</DialogTitle>
          </DialogHeader>
          <div className="py-4">
            <p className="text-sm text-muted-foreground">Are you sure? This action cannot be undone.</p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsDeleteDialogOpen(false)} disabled={deleteCustomerMutation.isPending}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleDeleteCustomer} disabled={deleteCustomerMutation.isPending}>
              {deleteCustomerMutation.isPending ? 'Deleting...' : 'Delete'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};
