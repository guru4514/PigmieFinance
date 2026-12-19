import React, { useState, useEffect } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/shared/components/ui/dialog';
import { Button } from '@/shared/components/ui/button';
import { Label } from '@/shared/components/ui/label';
import { LoadingSpinner } from '@/shared/components/ui/loading-spinner';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/shared/lib/api-client';
import { toast } from 'sonner';

interface CollectionReversalDialogProps {
  collectionId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

function extractReversalErrorMessage(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'response' in error) {
    const data = (
      error as {
        response?: {
          data?: { error?: { message?: unknown }; message?: unknown };
        };
      }
    ).response?.data;
    const msg = data?.error?.message ?? data?.message;
    if (typeof msg === 'string' && msg.trim()) return msg;
    if (Array.isArray(msg)) {
      const parts = msg.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
      if (parts.length > 0) return parts.join(', ');
    }
  }
  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }
  return 'Failed to reverse collection';
}

export function CollectionReversalDialog({
  collectionId,
  open,
  onOpenChange,
}: CollectionReversalDialogProps) {
  const [reason, setReason] = useState('');
  const [validationError, setValidationError] = useState('');
  const queryClient = useQueryClient();

  useEffect(() => {
    if (open) {
      setReason('');
      setValidationError('');
    }
  }, [open]);

  const reverseMutation = useMutation({
    mutationFn: async (data: { reason: string }) => {
      return apiClient.collections.reverseCollection(collectionId, data);
    },
    onSuccess: () => {
      toast.success('Collection reversed successfully');
      queryClient.invalidateQueries({ queryKey: ['collections'] });
      queryClient.invalidateQueries({ queryKey: ['loans'] });
      queryClient.invalidateQueries({ queryKey: ['collections', 'due-today'] });
      queryClient.invalidateQueries({ queryKey: ['reports'] });
      onOpenChange(false);
      setReason('');
      setValidationError('');
    },
    onError: (error: unknown) => {
      toast.error(extractReversalErrorMessage(error));
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!collectionId) return;
    const trimmedReason = reason.trim();
    if (trimmedReason.length < 10) {
      const message = 'Reason must be at least 10 characters long (excluding leading/trailing spaces)';
      setValidationError(message);
      toast.error(message);
      return;
    }
    setValidationError('');
    reverseMutation.mutate({ reason: trimmedReason });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[425px] bg-card border-border text-foreground">
        <DialogHeader>
          <DialogTitle>Reverse Collection</DialogTitle>
          <DialogDescription>
            Provide a reason for reversing this collection. This action cannot be undone.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="reversal-reason">Reason (min 10 characters)</Label>
            <textarea
              id="reversal-reason"
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                if (validationError && e.target.value.trim().length >= 10) {
                  setValidationError('');
                }
              }}
              placeholder="e.g., Entered wrong amount by mistake"
              className="flex min-h-[80px] w-full rounded-md border border-input bg-background/50 px-3 py-2 text-sm text-foreground ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
              required
            />
            {validationError && (
              <p role="alert" className="text-sm text-destructive">
                {validationError}
              </p>
            )}
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={reverseMutation.isPending}
            >
              Cancel
            </Button>
            <Button type="submit" variant="destructive" disabled={reverseMutation.isPending}>
              {reverseMutation.isPending && <LoadingSpinner className="mr-2 h-4 w-4" />}
              Confirm Reversal
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
