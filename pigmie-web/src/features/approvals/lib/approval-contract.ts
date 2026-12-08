export interface ApprovalStaffRef {
  id?: string;
  fullName: string;
}

export interface ApprovalRequest {
  id: string;
  actionType: string;
  status: string;
  reason?: string | null;
  entityType: string;
  entityId: string;
  payload?: unknown;
  createdAt: string;
  submittedById?: string;
  requestedById?: string;
  submittedBy?: ApprovalStaffRef;
  reviewedBy?: ApprovalStaffRef;
  reviewNote?: string | null;
}

export interface ApprovalPayloadSummaryItem {
  label: string;
  value: string;
}

/** Returns true when the signed-in user submitted this approval request and must not self-review it. */
export function isSelfSubmittedApproval(
  request: Pick<ApprovalRequest, 'submittedById' | 'requestedById' | 'submittedBy'>,
  currentUserId?: string,
): boolean {
  if (!currentUserId) return false;
  const requesterId =
    request.submittedById ?? request.requestedById ?? request.submittedBy?.id;
  return requesterId === currentUserId;
}

function formatInr(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(amount);
}

function humanizeKey(key: string): string {
  return key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

/** Format `request.payload` into readable summary items for reviewers. */
export function summarizeApprovalPayload(
  request: Pick<ApprovalRequest, 'actionType' | 'payload'>,
): ApprovalPayloadSummaryItem[] {
  const { payload } = request;
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return [];
  }

  const record = payload as Record<string, unknown>;
  const items: ApprovalPayloadSummaryItem[] = [];

  for (const [key, raw] of Object.entries(record)) {
    if (raw === null || raw === undefined || raw === '') continue;

    if (key === 'preClosureAmount' && typeof raw === 'number' && Number.isFinite(raw)) {
      items.push({ label: 'Pre-Closure Amount', value: formatInr(raw) });
      continue;
    }
    if (key === 'fromInstallmentNumber' && typeof raw === 'number') {
      items.push({ label: 'From Installment', value: `#${raw}` });
      continue;
    }
    if (key === 'newTenure' && typeof raw === 'number') {
      items.push({ label: 'New Tenure', value: `${raw} installments` });
      continue;
    }

    const formattedValue =
      typeof raw === 'object' ? JSON.stringify(raw) : String(raw);
    items.push({ label: humanizeKey(key), value: formattedValue });
  }

  return items;
}
