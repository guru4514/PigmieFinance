import React, { useState } from 'react';
import { Button } from '@/shared/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/shared/components/ui/dialog';
import { Textarea } from '@/shared/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/components/ui/select';
import { apiClient } from '@/shared/lib/api-client';
import { LoadingSpinner } from '@/shared/components/ui/loading-spinner';
import { MessageSquare } from 'lucide-react';
import { toast } from 'sonner';
import {
  buildSmsTemplates,
  extractSmsErrorMessage,
  hasUnsubstitutedSmsPlaceholders,
  isValidSmsPhone,
  sanitizeSmsPhone,
  type SmsTemplateKey,
} from '@/features/notifications/sms-helpers';

interface SmsDialogProps {
  customerName: string;
  customerPhone: string;
}

export const SmsDialog: React.FC<SmsDialogProps> = ({ customerName, customerPhone }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [template, setTemplate] = useState<SmsTemplateKey>('custom');
  const [message, setMessage] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const templates = buildSmsTemplates(customerName);
  const hasPlaceholders = hasUnsubstitutedSmsPlaceholders(message);

  const handleOpenChange = (open: boolean) => {
    setIsOpen(open);
    if (!open) {
      setErrorMessage(null);
    }
  };

  const handleTemplateChange = (val: string) => {
    const key = (val in templates ? val : 'custom') as SmsTemplateKey;
    setTemplate(key);
    setMessage(templates[key]);
    setErrorMessage(null);
  };

  const handleSend = async () => {
    const trimmedMessage = message.trim();
    if (!trimmedMessage) return;

    if (hasUnsubstitutedSmsPlaceholders(trimmedMessage)) {
      const msg = 'Replace the [Amount], [Receipt No], or [Days] placeholders before sending.';
      setErrorMessage(msg);
      toast.error(msg);
      return;
    }

    const sanitizedPhone = sanitizeSmsPhone(customerPhone);
    if (!isValidSmsPhone(sanitizedPhone)) {
      const msg = 'Customer phone number is invalid for SMS delivery.';
      setErrorMessage(msg);
      toast.error(msg);
      return;
    }

    try {
      setIsSending(true);
      setErrorMessage(null);
      const result = await apiClient.notifications.sendSms({
        phone: sanitizedPhone,
        message: trimmedMessage,
      });
      if (result?.success === true) {
        toast.success('SMS sent successfully');
        setIsOpen(false);
        setMessage('');
        setTemplate('custom');
        return;
      }
      const deliveryFailedMessage =
        'SMS could not be delivered. SMS delivery may be disabled in staging or the SMS provider is unavailable.';
      setErrorMessage(deliveryFailedMessage);
      toast.error(deliveryFailedMessage);
    } catch (error) {
      const msg = extractSmsErrorMessage(error);
      setErrorMessage(msg);
      toast.error(msg);
    } finally {
      setIsSending(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button variant="outline" className="border-border text-foreground/80 hover:bg-muted hover:text-foreground">
          <MessageSquare className="w-4 h-4 mr-2" />
          Send SMS
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md bg-card border-border text-foreground">
        <DialogHeader>
          <DialogTitle>Send SMS to {customerName}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 py-4">
          <div className="space-y-2">
            <label className="text-sm font-medium text-foreground/80">Template</label>
            <Select value={template} onValueChange={handleTemplateChange}>
              <SelectTrigger className="bg-card border-border text-foreground">
                <SelectValue placeholder="Select a template" />
              </SelectTrigger>
              <SelectContent className="bg-card border-border text-foreground">
                <SelectItem value="custom">Custom Message</SelectItem>
                <SelectItem value="collectionReminder">Collection Reminder</SelectItem>
                <SelectItem value="collectionReceipt">Collection Receipt</SelectItem>
                <SelectItem value="loanApproved">Loan Approved</SelectItem>
                <SelectItem value="paymentOverdue">Payment Overdue</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <label className="text-sm font-medium text-foreground/80">Message Preview</label>
            <Textarea
              className="min-h-[100px] bg-card border-border text-foreground"
              placeholder="Type your message here..."
              maxLength={1600}
              value={message}
              onChange={(e) => {
                setMessage(e.target.value);
                if (errorMessage) setErrorMessage(null);
              }}
            />
            {hasPlaceholders && (
              <p className="text-xs text-amber-600 dark:text-amber-400">
                Fill in any [bracketed] template details before sending.
              </p>
            )}
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
            >
              {errorMessage}
            </div>
          )}

          <Button
            className="w-full bg-primary hover:bg-primary/90 text-primary-foreground"
            onClick={handleSend}
            disabled={isSending || !message.trim()}
          >
            {isSending ? <LoadingSpinner className="w-4 h-4 mr-2" /> : null}
            {isSending ? 'Sending...' : 'Send Message'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
};
