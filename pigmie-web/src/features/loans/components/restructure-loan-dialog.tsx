import React, { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/shared/components/ui/dialog';
import { Button } from '@/shared/components/ui/button';
import { Input } from '@/shared/components/ui/input';
import { LoadingSpinner } from '@/shared/components/ui/loading-spinner';
import { useRestructureLoan, Loan, useLoanSchedule } from '../hooks/use-loans';
import { RefreshCw } from 'lucide-react';
import {
  extractLoanApiErrorMessage,
  extractScheduleRows,
  getRestructurableInstallments,
  normalizeScheduleRowAmounts,
} from '../lib/loan-schedule-contract';

const restructureSchema = z.object({
  fromInstallmentNumber: z.number().int().min(1, 'Select an installment'),
  newTenure: z.number().int('Tenure must be a whole number').min(1, 'Tenure must be at least 1'),
  reason: z.string().optional(),
});

type RestructureFormValues = z.infer<typeof restructureSchema>;

interface RestructureLoanDialogProps {
  loan: Loan;
  trigger?: React.ReactNode;
}

export const RestructureLoanDialog: React.FC<RestructureLoanDialogProps> = ({ loan, trigger }) => {
  const [open, setOpen] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const queryClient = useQueryClient();
  const restructureLoan = useRestructureLoan();
  const {
    data: scheduleResponse,
    isLoading: scheduleLoading,
    isError: scheduleError,
  } = useLoanSchedule(loan.id);

  const schedule = extractScheduleRows(scheduleResponse);
  const restructurableInstallments = getRestructurableInstallments(schedule);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<RestructureFormValues>({
    resolver: zodResolver(restructureSchema),
    defaultValues: {
      fromInstallmentNumber: 0,
      newTenure: 1,
      reason: '',
    },
  });

  useEffect(() => {
    if (open) {
      setSubmitError('');
    }
  }, [open]);

  const onSubmit = async (data: RestructureFormValues) => {
    setSubmitError('');
    try {
      await restructureLoan.mutateAsync({
        id: loan.id,
        data: {
          fromInstallmentNumber: data.fromInstallmentNumber,
          newTenure: data.newTenure,
          ...(data.reason?.trim() ? { reason: data.reason.trim() } : {}),
        },
      });
      await queryClient.invalidateQueries({ queryKey: ['loans', loan.id, 'schedule'] });
      setOpen(false);
      reset();
    } catch (error: unknown) {
      setSubmitError(extractLoanApiErrorMessage(error, 'Failed to restructure loan.'));
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger || (
          <Button variant="outline" size="sm" className="gap-2">
            <RefreshCw className="h-4 w-4" />
            Restructure
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-[425px] bg-card border-border text-foreground">
        <DialogHeader>
          <DialogTitle>Restructure Loan</DialogTitle>
          <DialogDescription className="text-muted-foreground">
            Change the remaining tenure of this loan starting from an unpaid pending or overdue installment.
          </DialogDescription>
        </DialogHeader>

        {scheduleLoading ? (
          <div className="flex justify-center p-8">
            <LoadingSpinner className="w-6 h-6 text-primary" />
          </div>
        ) : scheduleError ? (
          <div className="p-4 text-center text-sm text-destructive" role="alert">
            Could not load the loan schedule. Close and retry.
          </div>
        ) : restructurableInstallments.length === 0 ? (
          <div className="p-4 text-center text-muted-foreground">
            No pending or overdue installments available to restructure.
          </div>
        ) : (
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4 pt-4">
            {submitError && (
              <div
                role="alert"
                className="p-3 rounded-md bg-destructive/15 border border-destructive/40 text-destructive text-sm"
              >
                {submitError}
              </div>
            )}

            <div className="space-y-2">
              <label htmlFor="restructure-from-installment" className="text-sm font-medium text-foreground/90">
                Start from Installment
              </label>
              <select
                id="restructure-from-installment"
                {...register('fromInstallmentNumber', { valueAsNumber: true })}
                className="flex h-10 w-full rounded-md border border-border bg-muted px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
              >
                <option value={0}>Select installment...</option>
                {restructurableInstallments.map((inst) => {
                  const amounts = normalizeScheduleRowAmounts(inst);
                  return (
                    <option key={inst.id} value={inst.installmentNumber}>
                      #{inst.installmentNumber} ({String(inst.status).toUpperCase()} — Due:{' '}
                      {new Date(inst.dueDate).toLocaleDateString()} — ₹
                      {amounts.dueAmount.toLocaleString('en-IN', { maximumFractionDigits: 2 })})
                    </option>
                  );
                })}
              </select>
              {errors.fromInstallmentNumber && (
                <p className="text-sm text-destructive">{errors.fromInstallmentNumber.message}</p>
              )}
            </div>

            <div className="space-y-2">
              <label htmlFor="restructure-new-tenure" className="text-sm font-medium text-foreground/90">
                New Remaining Tenure
              </label>
              <Input
                id="restructure-new-tenure"
                type="number"
                min={1}
                step={1}
                {...register('newTenure', { valueAsNumber: true })}
                className="bg-muted border-border text-foreground"
                placeholder="e.g. 10"
              />
              {errors.newTenure && (
                <p className="text-sm text-destructive">{errors.newTenure.message}</p>
              )}
            </div>

            <div className="space-y-2">
              <label htmlFor="restructure-reason" className="text-sm font-medium text-foreground/90">
                Reason (Optional)
              </label>
              <textarea
                id="restructure-reason"
                {...register('reason')}
                className="flex min-h-[80px] w-full rounded-md border border-border bg-muted px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                placeholder="Why is this loan being restructured?"
              />
              {errors.reason && <p className="text-sm text-destructive">{errors.reason.message}</p>}
            </div>

            <DialogFooter className="pt-4">
              <Button
                type="button"
                variant="ghost"
                onClick={() => setOpen(false)}
                className="text-muted-foreground hover:text-foreground hover:bg-muted"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={restructureLoan.isPending}
                className="bg-primary hover:bg-primary/90 text-primary-foreground gap-2"
              >
                {restructureLoan.isPending ? <LoadingSpinner className="w-4 h-4" /> : <RefreshCw className="w-4 h-4" />}
                Restructure
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
};
