import React, { useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useLoanDetails, useApproveLoan, useDisburseLoan, useLoanSchedule, useMarkDefaultLoan, useRejectLoan, useWriteOffLoan } from '../hooks/use-loans';
import {
  useDocuments,
  useUploadDocument,
  useDownloadDocument,
  useDeleteDocument,
  getDocumentDisplayName,
  formatDocumentSize,
  type DocumentRecord,
} from '@/features/documents/hooks/use-documents';
import { LoanStatusBadge } from '../components/loan-status-badge';
import { LoanScheduleTable } from '../components/loan-schedule-table';
import { RestructureLoanDialog } from '../components/restructure-loan-dialog';
import { PreCloseLoanDialog } from '../components/pre-close-loan-dialog';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/shared/components/ui/card';
import { Button } from '@/shared/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/shared/components/ui/dialog';
import { Textarea } from '@/shared/components/ui/textarea';
import { ArrowLeft, CheckCircle, AlertTriangle, FileText, Download, User, Play, RefreshCw, MessageCircle, Receipt, Upload, Trash2, Undo, Loader2 } from 'lucide-react';
import { RoleGate } from '@/shared/components/auth/role-gate';
import { LoadingSpinner } from '@/shared/components/ui/loading-spinner';
import { apiClient } from '@/shared/lib/api-client';
import { extractApiErrorMessage } from '@/shared/lib/utils';
import { toast } from 'sonner';
import { openWhatsApp, generateReceiptMessage } from '@/shared/lib/whatsapp';
import { ReceiptModal, type ReceiptModalCollection } from '@/features/collections/components/receipt-modal';
import { CollectionReversalDialog } from '@/features/collections/components/collection-reversal-dialog';
import { receiptDate } from '@/features/collections/lib/receipt';
import { useTranslation } from 'react-i18next';
import { CollectionEvidenceButton } from '@/features/collections/components/collection-evidence-button';
import { getNextLoanInstallment, getShareableLoanCollection } from '../lib/loan-detail-contract';

type Tab = 'overview' | 'schedule' | 'collections' | 'documents';

export const LoanDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const { t, i18n } = useTranslation();
  const { data: loanResponse, isLoading: loading, isError: loanError, error: loanLoadError, refetch: refetchLoan } = useLoanDetails(id || '');
  const loan = loanResponse;
  
  const { data: scheduleResponse, isLoading: scheduleLoading } = useLoanSchedule(id || '');
  const schedule = Array.isArray(scheduleResponse) ? scheduleResponse : scheduleResponse?.data || [];

  const approveLoan = useApproveLoan();
  const rejectLoan = useRejectLoan();
  const writeOffLoan = useWriteOffLoan();


  const disburseLoan = useDisburseLoan();
  const markDefaultLoan = useMarkDefaultLoan();
  
  const { data: documentsResponse, isLoading: documentsLoading } = useDocuments('loan', id || '');
  const documents: DocumentRecord[] = documentsResponse || [];
  const uploadDocument = useUploadDocument('loan', id || '');
  const downloadDocument = useDownloadDocument();
  const deleteDocument = useDeleteDocument('loan', id || '');

  const [activeTab, setActiveTab] = useState<Tab>('overview');
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const [downloadingStatement, setDownloadingStatement] = useState(false);
  const [selectedReceipt, setSelectedReceipt] = useState<ReceiptModalCollection | null>(null);
  const [receiptModalOpen, setReceiptModalOpen] = useState(false);
  const [reversalCollectionId, setReversalCollectionId] = useState<string | null>(null);
  const [docPendingDelete, setDocPendingDelete] = useState<DocumentRecord | null>(null);
  const [loanActionDialog, setLoanActionDialog] = useState<'reject' | 'default' | 'write_off' | null>(null);
  const [loanActionReason, setLoanActionReason] = useState('');

  const closeLoanActionDialog = () => {
    if (rejectLoan.isPending || markDefaultLoan.isPending || writeOffLoan.isPending) return;
    setLoanActionDialog(null);
    setLoanActionReason('');
  };

  const handleConfirmLoanAction = () => {
    if (!loan || !loanActionDialog) return;
    if (loanActionDialog === 'default') {
      markDefaultLoan.mutate(loan.id, { onSettled: () => closeLoanActionDialog() });
      return;
    }
    const reason = loanActionReason.trim();
    if (!reason) return;
    if (loanActionDialog === 'reject') {
      rejectLoan.mutate({ id: loan.id, reason }, { onSuccess: () => closeLoanActionDialog() });
    } else if (loanActionDialog === 'write_off') {
      writeOffLoan.mutate({ id: loan.id, reason }, { onSuccess: () => closeLoanActionDialog() });
    }
  };

  const handleDownloadStatement = async () => {
    if (!loan) return;
    try {
      setDownloadingStatement(true);
      const blob = await apiClient.loans.downloadLoanStatement(loan.id);
      const url = window.URL.createObjectURL(blob as Blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `loan-statement-${loan.id}.pdf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => window.URL.revokeObjectURL(url), 1000);
      toast.success('Statement downloaded successfully');
    } catch {
      console.error('Failed to download statement.');
      toast.error('Failed to download statement');
    } finally {
      setDownloadingStatement(false);
    }
  };

  const effectiveSchedule = schedule.length > 0 ? schedule : (loan?.schedule ?? []);
  const nextInstallment = getNextLoanInstallment(effectiveSchedule, { loanStatus: loan?.status });
  const shareableCollection = getShareableLoanCollection(loan?.collections);
  const customerPhone = loan?.customer?.phone || loan?.customer?.phoneNumber;
  const canRecordPayment = loan?.status === 'active' || loan?.status === 'defaulted';

  const handleShareReceipt = () => {
    if (!loan || !shareableCollection || !customerPhone) return;
    const rawDate = shareableCollection.collectionDate || shareableCollection.collectedAt || '';
    const msg = generateReceiptMessage({
      customerName: loan.customer?.fullName || loan.customerId,
      amount: Number(shareableCollection.amount),
      date: rawDate ? receiptDate(rawDate, i18n.language) : 'N/A',
      loanId: loan.id,
      outstandingBalance: Number(loan.outstandingBalance ?? 0),
    });
    openWhatsApp(customerPhone, msg);
  };

  if (loading) {
    return <div className="p-8 flex justify-center"><LoadingSpinner className="w-8 h-8 text-primary" /></div>;
  }

  if (loanError) {
    return (
      <div className="p-8 text-center space-y-3" role="alert">
        <p className="text-destructive">
          {extractApiErrorMessage(loanLoadError, 'Failed to load loan details.')}
        </p>
        <Button variant="outline" size="sm" onClick={() => void refetchLoan()}>
          Retry
        </Button>
      </div>
    );
  }

  if (!loan) {
    return <div className="p-8 text-center text-destructive">Loan not found</div>;
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto p-4 md:p-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div className="flex items-center gap-4">
          <Button variant="ghost" size="icon" className="rounded-full hover:bg-muted text-muted-foreground" asChild>
            <Link to="/app/loans" aria-label="Back to loans">
              <ArrowLeft className="h-5 w-5" />
            </Link>
          </Button>
          <div>
            <div className="flex flex-wrap items-center gap-2 sm:gap-3">
              <h1 className="text-2xl font-bold text-foreground tracking-tight">Loan {loan.loanCode || loan.id.slice(0, 8)}</h1>
              <LoanStatusBadge status={loan.status} />
            </div>
            <p className="text-sm text-muted-foreground mt-1">Borrower: {loan.customer?.fullName || loan.customerId}</p>
          </div>
        </div>

        <div className="flex gap-2 flex-wrap">
          <RoleGate allowedRoles={['org_admin', 'branch_manager', 'accountant', 'agent']}>
            <Button
              onClick={() => {
                const latestCol = loan.collections?.[0];
                if (!latestCol) return;
                setSelectedReceipt({
                  id: latestCol.id,
                  state: latestCol.status === 'reversed' ? 'reversed' : 'confirmed',
                  amount: Number(latestCol.amount),
                  collectionDate: latestCol.collectionDate || latestCol.collectedAt || '',
                  collectionMethod: latestCol?.collectionMethod || 'cash',
                  customerName: loan.customer?.fullName || loan.customerId,
                  customerPhone: loan.customer?.phone || loan.customer?.phoneNumber,
                  loanId: loan.id,
                  loanCode: loan.loanCode,
                  outstandingBalance: Number(loan.outstandingBalance ?? 0),
                  receiptNumber: latestCol?.receiptNumber || undefined,
                });
                setReceiptModalOpen(true);
              }}
              disabled={!loan.collections?.length}
              className="bg-blue-500/15 text-blue-700 dark:text-blue-300 hover:bg-blue-500/25 border border-blue-500/40 gap-2 disabled:opacity-60 disabled:cursor-not-allowed"
            >
              <Receipt className="h-4 w-4" />
              View Receipt
            </Button>
            <Button
              onClick={handleShareReceipt}
              disabled={!shareableCollection || !customerPhone}
              title={
                !shareableCollection
                  ? 'No confirmed collection available to share'
                  : !customerPhone
                    ? 'No phone number available'
                    : undefined
              }
              className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/25 border border-emerald-500/40 gap-2 disabled:opacity-60 disabled:cursor-not-allowed"
            >
              <MessageCircle className="h-4 w-4" />
              Share Receipt
            </Button>
            <Button
              onClick={handleDownloadStatement}
              disabled={downloadingStatement}
              className="bg-muted text-foreground hover:bg-muted border border-border gap-2"
            >
              {downloadingStatement ? <LoadingSpinner className="w-4 h-4" /> : <Download className="h-4 w-4" />}
              Statement
            </Button>
          </RoleGate>
          <RoleGate allowedRoles={['org_admin', 'branch_manager']}>
            {loan.status === 'pending_approval' && (
              <>
                <Button 
                  onClick={() => approveLoan.mutate(loan.id)}
                  disabled={approveLoan.isPending}
                  className="bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/30 border border-emerald-500/40 gap-2"
                >
                  {approveLoan.isPending ? <LoadingSpinner className="w-4 h-4" /> : <CheckCircle className="h-4 w-4" />}
                  Approve
                </Button>
                <Button 
                  onClick={() => {
                    setLoanActionReason('');
                    setLoanActionDialog('reject');
                  }}
                  disabled={rejectLoan.isPending}
                  className="bg-red-500/15 text-red-800 dark:text-red-300 hover:bg-red-500/25 border border-red-500/40 gap-2"
                >
                  Reject
                </Button>
              </>
            )}
            {loan.status === 'approved' && (
              <Button 
                onClick={() => disburseLoan.mutate(loan.id)}
                disabled={disburseLoan.isPending}
                className="bg-primary/20 text-primary hover:bg-primary/30 border border-primary/30 gap-2"
              >
                {disburseLoan.isPending ? <LoadingSpinner className="w-4 h-4" /> : <Play className="h-4 w-4" />}
                Disburse
              </Button>
            )}
            {loan.status === 'active' && (
              <>
                <PreCloseLoanDialog
                  loanId={loan.id}
                  trigger={
                    <Button className="bg-purple-500/20 text-purple-700 dark:text-purple-400 hover:bg-purple-500/30 border border-purple-500/40 gap-2">
                      <CheckCircle className="h-4 w-4" />
                      Pre-Close
                    </Button>
                  }
                />
                <RestructureLoanDialog 
                  loan={loan} 
                  trigger={
                    <Button className="bg-blue-500/20 text-blue-700 dark:text-blue-400 hover:bg-blue-500/30 border border-blue-500/40 gap-2">
                      <RefreshCw className="h-4 w-4" />
                      Restructure
                    </Button>
                  } 
                />
                <Button 
                  onClick={() => {
                    setLoanActionReason('');
                    setLoanActionDialog('default');
                  }}
                  disabled={markDefaultLoan.isPending}
                  className="bg-yellow-500/20 text-amber-800 dark:text-yellow-300 hover:bg-yellow-500/30 border border-amber-500/40 gap-2"
                >
                  {markDefaultLoan.isPending ? <LoadingSpinner className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
                  Mark Default
                </Button>
                <RoleGate allowedRoles={['org_admin']}>
                  <Button 
                    onClick={() => {
                      setLoanActionReason('');
                      setLoanActionDialog('write_off');
                    }}
                    disabled={writeOffLoan.isPending}
                    className="bg-red-500/15 text-red-800 dark:text-red-300 hover:bg-red-500/25 border border-red-500/40 gap-2"
                  >
                    {writeOffLoan.isPending ? <LoadingSpinner className="w-4 h-4" /> : null}
                    Write Off
                  </Button>
                </RoleGate>
              </>
            )}
          </RoleGate>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex space-x-1 border-b border-border overflow-x-auto no-scrollbar">
        {(['overview', 'schedule', 'collections', 'documents'] as Tab[]).map((tab) => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className={`px-4 py-2 text-sm font-medium border-b-2 whitespace-nowrap transition-colors ${
              activeTab === tab
                ? 'border-primary text-primary'
                : 'border-transparent text-muted-foreground hover:text-foreground hover:border-border'
            }`}
          >
            {tab.charAt(0).toUpperCase() + tab.slice(1)}
          </button>
        ))}
      </div>

      {/* Content */}
      <div className="mt-6">
        {activeTab === 'overview' && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <Card className="md:col-span-2 border-border bg-card backdrop-blur-xl">
              <CardHeader>
                <CardTitle className="text-foreground text-lg"> {t('loans.details')} </CardTitle>
              </CardHeader>
              <CardContent className="grid grid-cols-2 gap-y-6 gap-x-4">
                <div>
                  <p className="text-sm text-muted-foreground"> {t('loans.principalAmount')} </p>
                  <p className="text-xl font-semibold text-foreground">₹{Number(loan.principalAmount ?? loan.amount ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}</p>
                </div>
                <div>
                  <p className="text-sm text-muted-foreground"> {t('loans.remainingBalance')} </p>
                  <p className="text-xl font-semibold text-foreground">₹{Number(loan.outstandingBalance ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}</p>
                </div>
                <div>
                  <p className="text-sm text-muted-foreground"> {t('loans.interestRate')} </p>
                  <p className="text-lg font-medium text-foreground">{loan.interestRateAnnual == null ? 'Unavailable' : `${Number(loan.interestRateAnnual)}% p.a.`}</p>
                </div>
                <div>
                  <p className="text-sm text-muted-foreground"> {t('loans.tenure')} </p>
                  <p className="text-lg font-medium text-foreground">{loan.tenure} Installments</p>
                </div>
                <div>
                  <p className="text-sm text-muted-foreground"> {t('loans.startDate')} </p>
                  <p className="text-base text-foreground">{loan.startDate ? new Date(loan.startDate).toLocaleDateString() : 'N/A'}</p>
                </div>
                <div>
                  <p className="text-sm text-muted-foreground"> {t('loans.endDate')} </p>
                  <p className="text-base text-foreground">{loan.expectedEndDate ? new Date(loan.expectedEndDate).toLocaleDateString() : 'N/A'}</p>
                </div>
              </CardContent>
            </Card>

            <Card className="border-border bg-card backdrop-blur-xl">
              <CardHeader>
                <CardTitle className="text-foreground text-lg"> {t('loans.nextPayment')} </CardTitle>
              </CardHeader>
              <CardContent>
                {nextInstallment ? (
                  <div className="p-4 rounded-xl bg-muted border border-border">
                    <p className="text-sm text-muted-foreground mb-1">Due Date</p>
                    <p className="text-lg font-medium text-foreground mb-3">
                      {receiptDate(nextInstallment.dueDate, i18n.language)}
                    </p>
                    <p className="text-sm text-muted-foreground mb-1">{t('deposits.amount')}</p>
                    <p className="text-2xl font-bold text-primary">
                      ₹{nextInstallment.remainingAmount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                    </p>
                    {nextInstallment.paidAmount > 0 && (
                      <p className="text-xs text-muted-foreground mt-1">
                        ₹{nextInstallment.paidAmount.toLocaleString('en-IN', { maximumFractionDigits: 2 })} of ₹{nextInstallment.dueAmount.toLocaleString('en-IN', { maximumFractionDigits: 2 })} paid
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="text-center py-6 text-muted-foreground">
                    No upcoming payments
                  </div>
                )}
                {canRecordPayment && (
                  <RoleGate allowedRoles={['org_admin', 'branch_manager', 'agent']}>
                    <Button className="w-full mt-4 bg-primary hover:bg-primary/90 text-primary-foreground" asChild>
                      <Link to={`/app/collections/record/${loan.id}`}>
                        Record Payment
                      </Link>
                    </Button>
                  </RoleGate>
                )}
              </CardContent>
            </Card>
          </div>
        )}

        {activeTab === 'schedule' && (
          <div className="space-y-4">
            <h2 className="text-lg font-medium text-foreground">Repayment Schedule</h2>
            {scheduleLoading ? (
              <div className="flex justify-center p-8"><LoadingSpinner className="w-6 h-6 text-primary" /></div>
            ) : (
              <LoanScheduleTable payments={schedule} />
            )}
          </div>
        )}

        {activeTab === 'collections' && (
          <Card className="border-border bg-card backdrop-blur-xl">
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-foreground text-lg">Collection History</CardTitle>
                <CardDescription className="text-muted-foreground">Recent collections for this loan.</CardDescription>
              </div>
              {canRecordPayment && (
                <RoleGate allowedRoles={['org_admin', 'branch_manager', 'agent']}>
                  <Button size="sm" className="bg-primary hover:bg-primary/90 text-primary-foreground" asChild>
                    <Link to={`/app/collections/record/${loan.id}`}>
                      Record Payment
                    </Link>
                  </Button>
                </RoleGate>
              )}
            </CardHeader>
            <CardContent>
              {loan.collections && loan.collections.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-border text-xs text-muted-foreground uppercase">
                      <tr>
                        <th className="pb-3 font-medium">Receipt #</th>
                        <th className="pb-3 font-medium">{t('nav.date')}</th>
                        <th className="pb-3 font-medium">Method</th>
                        <th className="pb-3 font-medium">{t('deposits.amount')}</th>
                        <th className="pb-3 font-medium">Collected By</th>
                        <th className="pb-3 font-medium">{t('branches.status')}</th>
                        <th className="pb-3 font-medium text-right">{t('audit.action')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {loan.collections.map((col: {
                        id: string;
                        amount: number | string;
                        collectionDate?: string | null;
                        collectedAt?: string | null;
                        collectionMethod?: string | null;
                        receiptNumber?: string | null;
                        status?: string | null;
                        collectedBy?: { fullName?: string | null } | null;
                      }) => {
                        const colStatus = (col.status || 'recorded').toLowerCase();
                        const reversible = colStatus === 'recorded' || colStatus === 'verified';
                        return (
                        <tr key={col.id} className="hover:bg-muted/60 transition-colors">
                          <td className="py-3 font-mono text-xs text-foreground/80">
                            <div className="flex items-center gap-2">
                              <CollectionEvidenceButton collectionId={col.id} />
                              <span>{col.receiptNumber || `COL-${col.id.replace(/-/g, '').slice(0, 5).toUpperCase()}`}</span>
                            </div>
                          </td>
                          <td className="py-3 text-foreground/80">
                            {col.collectionDate || col.collectedAt
                              ? new Date(col.collectionDate || col.collectedAt!).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
                              : 'N/A'}
                          </td>
                          <td className="py-3 text-foreground/80 capitalize">
                            {col.collectionMethod || 'Cash'}
                          </td>
                          <td className="py-3 font-semibold text-emerald-700 dark:text-emerald-400">
                            ₹{Number(col.amount || 0).toLocaleString('en-IN')}
                          </td>
                          <td className="py-3 text-muted-foreground text-xs">
                            {col.collectedBy?.fullName || 'Staff'}
                          </td>
                          <td className="py-3">
                            <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${
                              colStatus === 'reversed'
                                ? 'bg-red-500/20 text-red-700 dark:text-red-400'
                                : colStatus === 'disputed'
                                  ? 'bg-amber-500/20 text-amber-700 dark:text-amber-400'
                                  : 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-400'
                            }`}>
                              {(col.status || 'recorded').toUpperCase()}
                            </span>
                          </td>
                          <td className="py-3 text-right">
                            <div className="flex justify-end gap-2">
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => {
                                  setSelectedReceipt({
                                    id: col.id,
                                    state: colStatus === 'reversed' ? 'reversed' : 'confirmed',
                                    amount: Number(col.amount),
                                    collectionDate: col.collectionDate || col.collectedAt || '',
                                    collectionMethod: col.collectionMethod || 'cash',
                                    customerName: loan.customer?.fullName || loan.customerId,
                                    customerPhone: loan.customer?.phone || loan.customer?.phoneNumber,
                                    loanId: loan.id,
                                    loanCode: loan.loanCode,
                                    outstandingBalance: Number(loan.outstandingBalance ?? 0),
                                    receiptNumber: col.receiptNumber || undefined,
                                  });
                                  setReceiptModalOpen(true);
                                }}
                                className="h-8 border-border hover:bg-muted text-foreground gap-1.5"
                              >
                                <Receipt className="h-3.5 w-3.5" />
                                View Receipt
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-8 border-border hover:bg-muted text-foreground gap-1.5"
                                onClick={async () => {
                                  try {
                                    const response = await apiClient.get(`/collections/${col.id}/receipt`, { responseType: 'blob' });
                                    const url = URL.createObjectURL(response.data);
                                    const a = document.createElement('a');
                                    a.href = url;
                                    a.download = `receipt-${col.receiptNumber || col.id.slice(0,8)}.pdf`;
                                    a.click();
                                    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
                                  } catch {
                                    toast.error('Failed to download receipt');
                                  }
                                }}
                              >
                                <Download className="w-3.5 h-3.5" /> Download
                              </Button>
                              <RoleGate allowedRoles={['org_admin', 'branch_manager']}>
                                {reversible && (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() => setReversalCollectionId(col.id)}
                                    className="h-8 border-rose-500/40 text-rose-700 dark:text-rose-400 hover:bg-rose-500/10 gap-1.5"
                                  >
                                    <Undo className="h-3.5 w-3.5" />
                                    Reverse
                                  </Button>
                                )}
                              </RoleGate>
                            </div>
                          </td>
                        </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="text-center py-12 text-muted-foreground">
                  <User className="h-12 w-12 mx-auto mb-3 opacity-20" />
                  <p>No collection records yet.</p>
                </div>
              )}
            </CardContent>
          </Card>
        )}

        {activeTab === 'documents' && (
          <div className="space-y-4">
            <div className="flex justify-between items-center">
              <h2 className="text-lg font-medium text-foreground">Loan Documents</h2>
              <RoleGate allowedRoles={['org_admin', 'branch_manager', 'agent']}>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,application/pdf"
                  className="hidden"
                  ref={fileInputRef}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      uploadDocument.mutate({ file, documentType: 'other' });
                      e.target.value = ''; // Reset input
                    }
                  }}
                />
                <Button 
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploadDocument.isPending}
                  className="bg-primary/20 text-primary hover:bg-primary/30 border border-primary/30 gap-2"
                >
                  {uploadDocument.isPending ? <LoadingSpinner className="w-4 h-4" /> : <Upload className="h-4 w-4" />}
                  Upload Document
                </Button>
              </RoleGate>
            </div>
            {documentsLoading ? (
              <div className="flex justify-center p-8"><LoadingSpinner className="w-6 h-6 text-primary" /></div>
            ) : documents.length === 0 ? (
              <div className="text-center py-12 text-muted-foreground border border-dashed border-border rounded-xl">
                <FileText className="h-12 w-12 mx-auto mb-3 opacity-20" />
                <p>No documents uploaded yet.</p>
                <RoleGate allowedRoles={['org_admin', 'branch_manager', 'agent']}>
                  <Button 
                    variant="link" 
                    onClick={() => fileInputRef.current?.click()}
                    className="text-primary mt-2"
                  >
                    Upload your first document
                  </Button>
                </RoleGate>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {documents.map((doc) => {
                  const displayName = getDocumentDisplayName(doc);
                  const sizeLabel = formatDocumentSize(doc.fileSizeBytes ?? doc.size);
                  return (
                    <Card key={doc.id} className="border-border bg-card hover:bg-muted/60 transition-colors group">
                      <CardContent className="p-4 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-3 overflow-hidden">
                          <div className="p-2 rounded-lg bg-primary/10 text-primary shrink-0">
                            <FileText className="h-5 w-5" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-foreground truncate">{displayName}</p>
                            <p className="text-xs text-muted-foreground capitalize">
                              {doc.documentType.replace(/_/g, ' ')}
                              {sizeLabel ? ` • ${sizeLabel}` : ''}
                              {' • '}
                              {new Date(doc.createdAt).toLocaleDateString()}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={`Download ${displayName}`}
                            title={`Download ${displayName}`}
                            onClick={() => downloadDocument.mutate(doc.id)}
                            disabled={downloadDocument.isPending}
                            className="text-muted-foreground hover:text-foreground rounded-full shrink-0"
                          >
                            {downloadDocument.isPending ? <LoadingSpinner className="w-4 h-4" /> : <Download className="h-4 w-4" />}
                          </Button>
                          <RoleGate allowedRoles={['org_admin', 'branch_manager']}>
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label={`Delete ${displayName}`}
                              title={`Delete ${displayName}`}
                              onClick={() => setDocPendingDelete(doc)}
                              disabled={deleteDocument.isPending}
                              className="text-muted-foreground hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10 rounded-full shrink-0"
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </RoleGate>
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      <ReceiptModal
        open={receiptModalOpen}
        onClose={() => setReceiptModalOpen(false)}
        collection={selectedReceipt}
      />

      <CollectionReversalDialog
        collectionId={reversalCollectionId || ''}
        open={!!reversalCollectionId}
        onOpenChange={(open) => !open && setReversalCollectionId(null)}
      />

      <Dialog
        open={!!docPendingDelete}
        onOpenChange={(open) => {
          if (!open && !deleteDocument.isPending) {
            setDocPendingDelete(null);
          }
        }}
      >
        <DialogContent className="sm:max-w-[425px] bg-card border-border text-foreground">
          <DialogHeader>
            <DialogTitle>Delete Document</DialogTitle>
            <DialogDescription>
              Are you sure you want to delete{' '}
              <span className="font-medium text-foreground">
                {docPendingDelete ? getDocumentDisplayName(docPendingDelete) : 'this document'}
              </span>
              ? This action cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setDocPendingDelete(null)}
              disabled={deleteDocument.isPending}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={async () => {
                if (!docPendingDelete) return;
                try {
                  await deleteDocument.mutateAsync(docPendingDelete.id);
                  setDocPendingDelete(null);
                } catch {
                  // Error toast is handled by useDeleteDocument
                }
              }}
              disabled={deleteDocument.isPending}
            >
              {deleteDocument.isPending ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" /> Deleting...
                </>
              ) : (
                'Delete'
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={loanActionDialog !== null}
        onOpenChange={(open) => {
          if (!open) closeLoanActionDialog();
        }}
      >
        <DialogContent className="sm:max-w-[425px] bg-card border-border text-foreground">
          <DialogHeader>
            <DialogTitle>
              {loanActionDialog === 'reject'
                ? 'Reject Loan Application'
                : loanActionDialog === 'write_off'
                  ? 'Write Off Loan'
                  : 'Mark Loan as Defaulted'}
            </DialogTitle>
            <DialogDescription>
              {loanActionDialog === 'reject'
                ? 'Provide a clear reason for rejecting this loan application.'
                : loanActionDialog === 'write_off'
                  ? 'Provide a clear reason for writing off this loan. This action is irreversible.'
                  : 'Are you sure you want to mark this loan as defaulted?'}
            </DialogDescription>
          </DialogHeader>
          {(loanActionDialog === 'reject' || loanActionDialog === 'write_off') && (
            <div className="space-y-2 py-2">
              <label htmlFor="loan-action-reason" className="text-sm font-medium text-foreground">
                Reason
              </label>
              <Textarea
                id="loan-action-reason"
                value={loanActionReason}
                onChange={(e) => setLoanActionReason(e.target.value)}
                placeholder={
                  loanActionDialog === 'reject'
                    ? 'Enter rejection reason...'
                    : 'Enter write-off reason...'
                }
              />
            </div>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={closeLoanActionDialog}
              disabled={rejectLoan.isPending || markDefaultLoan.isPending || writeOffLoan.isPending}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant={loanActionDialog === 'default' ? 'default' : 'destructive'}
              onClick={handleConfirmLoanAction}
              disabled={
                rejectLoan.isPending ||
                markDefaultLoan.isPending ||
                writeOffLoan.isPending ||
                ((loanActionDialog === 'reject' || loanActionDialog === 'write_off') &&
                  !loanActionReason.trim())
              }
            >
              {rejectLoan.isPending || markDefaultLoan.isPending || writeOffLoan.isPending ? (
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              ) : null}
              {loanActionDialog === 'reject'
                ? 'Confirm Rejection'
                : loanActionDialog === 'write_off'
                  ? 'Confirm Write Off'
                  : 'Confirm Default'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

