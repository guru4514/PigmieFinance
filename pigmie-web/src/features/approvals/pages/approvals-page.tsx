import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/shared/lib/api-client';
import { extractApiErrorMessage } from '@/shared/lib/utils';
import { Tabs, TabsList, TabsTrigger } from '@/shared/components/ui/tabs';
import { ApprovalCard } from '../components/approval-card';
import type { ApprovalRequest } from '../lib/approval-contract';
import { useAuth } from '@/shared/hooks/use-auth';
import { toast } from 'sonner';
import { AlertCircle, Loader2 } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from '@/shared/components/ui/dialog';
import { Button } from '@/shared/components/ui/button';
import { Textarea } from '@/shared/components/ui/textarea';
import { useTranslation } from 'react-i18next';

export function ApprovalsPage() {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState('pending');
  const [approvingId, setApprovingId] = useState<string | null>(null);
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [reviewNote, setReviewNote] = useState('');

  const { user } = useAuth();
  const queryClient = useQueryClient();
  const canReview =
    user?.userType === 'staff' &&
    (user.role === 'org_admin' || user.role === 'branch_manager');
  const currentUserId = user?.userType === 'staff' ? user.id : undefined;

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['approvals', activeTab],
    queryFn: async () => {
      const res = await apiClient.get('/approvals', { params: { status: activeTab } });
      return res.data;
    },
  });

  const approveMutation = useMutation({
    mutationFn: async (id: string) => {
      await apiClient.post(`/approvals/${id}/approve`);
    },
    onSuccess: () => {
      toast.success('Action approved successfully');
      setApprovingId(null);
      queryClient.invalidateQueries({ queryKey: ['approvals'] });
      queryClient.invalidateQueries({ queryKey: ['pending-approvals-count'] });
      queryClient.invalidateQueries({ queryKey: ['customers'] });
      queryClient.invalidateQueries({ queryKey: ['loans'] });
      queryClient.invalidateQueries({ queryKey: ['collections'] });
      queryClient.invalidateQueries({ queryKey: ['reports'] });
    },
    onError: (err: unknown) => {
      toast.error(extractApiErrorMessage(err, 'Failed to approve action'));
    },
  });

  const rejectMutation = useMutation({
    mutationFn: async ({ id, note }: { id: string; note: string }) => {
      await apiClient.post(`/approvals/${id}/reject`, { reviewNote: note });
    },
    onSuccess: () => {
      toast.success('Action rejected successfully');
      setRejectingId(null);
      setReviewNote('');
      queryClient.invalidateQueries({ queryKey: ['approvals'] });
      queryClient.invalidateQueries({ queryKey: ['pending-approvals-count'] });
    },
    onError: (err: unknown) => {
      toast.error(extractApiErrorMessage(err, 'Failed to reject action'));
    },
  });

  const handleTabChange = (nextTab: string) => {
    setActiveTab(nextTab);
    setApprovingId(null);
    setRejectingId(null);
    setReviewNote('');
  };

  const handleOpenApprove = (id: string) => {
    setApprovingId(id);
  };

  const handleCloseApprove = () => {
    if (approveMutation.isPending) return;
    setApprovingId(null);
  };

  const handleConfirmApprove = () => {
    if (!approvingId) return;
    approveMutation.mutate(approvingId);
  };

  const handleOpenReject = (id: string) => {
    setReviewNote('');
    setRejectingId(id);
  };

  const handleCloseReject = () => {
    if (rejectMutation.isPending) return;
    setRejectingId(null);
    setReviewNote('');
  };

  const handleReject = () => {
    if (!rejectingId) return;
    rejectMutation.mutate({ id: rejectingId, note: reviewNote.trim() });
  };

  const requests: ApprovalRequest[] = data?.data || [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-foreground">{t('approvals.title')}</h1>
        <p className="text-sm text-muted-foreground">Manage pending requests for sensitive actions</p>
      </div>

      <Tabs value={activeTab} onValueChange={handleTabChange}>
        <TabsList className="grid w-full max-w-md grid-cols-3">
          <TabsTrigger value="pending">{t('approvals.pending')}</TabsTrigger>
          <TabsTrigger value="approved">{t('approvals.approved')}</TabsTrigger>
          <TabsTrigger value="rejected">{t('approvals.rejected')}</TabsTrigger>
        </TabsList>

        <div className="mt-6">
          {isLoading ? (
            <div className="flex justify-center p-8">
              <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            </div>
          ) : isError ? (
            <div
              role="alert"
              className="text-center p-8 border rounded-lg border-destructive/40 bg-destructive/10 space-y-3"
            >
              <AlertCircle className="h-8 w-8 text-destructive mx-auto" />
              <p className="text-sm font-medium text-destructive">
                {extractApiErrorMessage(error, 'Failed to load approval requests.')}
              </p>
              <Button variant="outline" size="sm" onClick={() => void refetch()}>
                Retry
              </Button>
            </div>
          ) : requests.length === 0 ? (
            <div className="text-center p-8 text-muted-foreground border rounded-lg border-dashed">
              No {activeTab} approvals found.
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {requests.map((request) => (
                <ApprovalCard
                  key={request.id}
                  request={request}
                  currentUserId={currentUserId}
                  canReview={canReview}
                  isSubmitting={approveMutation.isPending || rejectMutation.isPending}
                  onApprove={handleOpenApprove}
                  onReject={handleOpenReject}
                />
              ))}
            </div>
          )}
        </div>
      </Tabs>

      <Dialog open={!!approvingId} onOpenChange={(open) => { if (!open) handleCloseApprove(); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Approve Request</DialogTitle>
            <DialogDescription>
              Are you sure you want to approve this action? It will execute immediately.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={handleCloseApprove} disabled={approveMutation.isPending}>
              {t('nav.cancel')}
            </Button>
            <Button onClick={handleConfirmApprove} disabled={approveMutation.isPending}>
              {approveMutation.isPending ? 'Approving...' : 'Confirm Approval'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!rejectingId} onOpenChange={(open) => { if (!open) handleCloseReject(); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reject Approval Request</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <label htmlFor="approval-rejection-note" className="text-sm font-medium">
                Rejection Note (Optional)
              </label>
              <Textarea
                id="approval-rejection-note"
                value={reviewNote}
                onChange={(e) => setReviewNote(e.target.value)}
                placeholder="Why is this request being rejected?"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={handleCloseReject} disabled={rejectMutation.isPending}>
              {t('nav.cancel')}
            </Button>
            <Button
              variant="destructive"
              onClick={handleReject}
              disabled={rejectMutation.isPending}
            >
              {rejectMutation.isPending ? 'Rejecting...' : 'Confirm Rejection'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
