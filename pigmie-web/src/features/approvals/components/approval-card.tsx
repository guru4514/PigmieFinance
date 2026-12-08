import { format } from 'date-fns';
import { Button } from '@/shared/components/ui/button';
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@/shared/components/ui/card';
import { Badge } from '@/shared/components/ui/badge';
import {
  isSelfSubmittedApproval,
  summarizeApprovalPayload,
  type ApprovalRequest,
} from '../lib/approval-contract';

interface ApprovalCardProps {
  request: ApprovalRequest;
  currentUserId?: string;
  onApprove?: (id: string) => void;
  onReject?: (id: string) => void;
  canReview?: boolean;
  isSubmitting?: boolean;
}

export function ApprovalCard({
  request,
  currentUserId,
  onApprove,
  onReject,
  canReview,
  isSubmitting = false,
}: ApprovalCardProps) {
  const getActionName = (type: string) => {
    return type
      .split('_')
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(' ');
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'approved':
        return 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30';
      case 'rejected':
        return 'bg-red-500/15 text-red-700 dark:text-red-400 border-red-500/30';
      default:
        return 'bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30';
    }
  };

  const payloadSummary = summarizeApprovalPayload(request);
  const isSelfRequest = isSelfSubmittedApproval(request, currentUserId);

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="text-lg font-medium">{getActionName(request.actionType)}</CardTitle>
          <Badge className={getStatusColor(request.status)} variant="outline">
            {request.status.toUpperCase()}
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="pb-3 text-sm space-y-2">
        <div className="flex justify-between gap-2">
          <span className="text-muted-foreground">Entity Type:</span>
          <span className="font-medium capitalize">{request.entityType}</span>
        </div>
        <div className="flex justify-between gap-2">
          <span className="text-muted-foreground">Target ID:</span>
          <span className="font-mono text-xs text-foreground break-all text-right">
            {request.entityId}
          </span>
        </div>
        <div className="flex justify-between gap-2">
          <span className="text-muted-foreground">Submitted By:</span>
          <span className="font-medium">{request.submittedBy?.fullName || 'System'}</span>
        </div>
        <div className="flex justify-between gap-2">
          <span className="text-muted-foreground">Date:</span>
          <span>{format(new Date(request.createdAt), 'PP p')}</span>
        </div>
        {payloadSummary.length > 0 && (
          <div className="bg-muted/60 border border-border p-2.5 rounded-md space-y-1">
            <span className="text-xs font-medium text-muted-foreground block">
              Request Details
            </span>
            {payloadSummary.map((item) => (
              <div key={item.label} className="flex justify-between gap-2 text-xs">
                <span className="text-muted-foreground">{item.label}:</span>
                <span className="font-medium text-foreground text-right">{item.value}</span>
              </div>
            ))}
          </div>
        )}
        {request.reason && (
          <div>
            <span className="text-muted-foreground block mb-1">Reason:</span>
            <p className="bg-muted p-2 rounded-md text-xs">{request.reason}</p>
          </div>
        )}
        {request.status !== 'pending' && request.reviewedBy && (
          <div className="flex justify-between mt-2 pt-2 border-t border-border">
            <span className="text-muted-foreground">Reviewed By:</span>
            <span>{request.reviewedBy.fullName}</span>
          </div>
        )}
        {request.status === 'rejected' && request.reviewNote && (
          <div>
            <span className="text-muted-foreground block mb-1">Rejection Note:</span>
            <p className="bg-red-500/10 border border-red-500/30 p-2 rounded-md text-xs text-red-700 dark:text-red-400">
              {request.reviewNote}
            </p>
          </div>
        )}
      </CardContent>
      {request.status === 'pending' && canReview && (
        <CardFooter className="flex flex-col gap-2 pt-0">
          {isSelfRequest ? (
            <p className="w-full text-xs text-muted-foreground text-center bg-muted/60 rounded-md p-2 border border-border">
              Submitted by you — another authorized staff member must review.
            </p>
          ) : (
            <div className="flex gap-2 w-full">
              <Button
                className="w-full bg-emerald-600 hover:bg-emerald-700 text-white"
                disabled={isSubmitting}
                onClick={() => onApprove?.(request.id)}
              >
                Approve
              </Button>
              <Button
                variant="destructive"
                className="w-full"
                disabled={isSubmitting}
                onClick={() => onReject?.(request.id)}
              >
                Reject
              </Button>
            </div>
          )}
        </CardFooter>
      )}
    </Card>
  );
}
