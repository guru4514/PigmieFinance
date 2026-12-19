export interface AuditFilterOption {
  value: string;
  label: string;
}

export const AUDIT_ACTION_OPTIONS: readonly AuditFilterOption[] = [
  { value: 'LOGIN', label: 'Login' },
  { value: '2fa.setup', label: '2FA Setup' },
  { value: '2fa.enable', label: '2FA Enabled' },
  { value: '2fa.disable', label: '2FA Disabled' },
  { value: 'organization.create', label: 'Organization Created' },
  { value: 'organization.update', label: 'Organization Updated' },
  { value: 'branch.create', label: 'Branch Created' },
  { value: 'branch.update', label: 'Branch Updated' },
  { value: 'branch.delete', label: 'Branch Deleted' },
  { value: 'staff.create', label: 'Staff Added' },
  { value: 'staff.update', label: 'Staff Updated' },
  { value: 'staff.accountSetup', label: 'Staff Account Setup' },
  { value: 'staff.accountSetup.rejected', label: 'Staff Account Setup Rejected' },
  { value: 'staff.delete', label: 'Staff Removed' },
  { value: 'customer.create', label: 'Customer Created' },
  { value: 'customer.update', label: 'Customer Updated' },
  { value: 'customer.delete', label: 'Customer Deleted' },
  { value: 'customer.update_kyc_status', label: 'Customer KYC Updated' },
  { value: 'customer.grant_portal_access', label: 'Portal Access Granted' },
  { value: 'customer.revoke_portal_access', label: 'Portal Access Revoked' },
  { value: 'customer.import', label: 'Customers Imported (Legacy)' },
  { value: 'customer.import_committed', label: 'Contacts Imported' },
  { value: 'customer.bulk_create', label: 'Customers Bulk Created' },
  { value: 'document.request_upload', label: 'Document Upload Requested' },
  { value: 'document.register', label: 'Document Registered' },
  { value: 'document.delete', label: 'Document Deleted' },
  { value: 'loan_product.create', label: 'Loan Product Created' },
  { value: 'loan_product.update', label: 'Loan Product Updated' },
  { value: 'loan_product.delete', label: 'Loan Product Deleted' },
  { value: 'loan.create', label: 'Loan Created' },
  { value: 'loan.approve', label: 'Loan Approved' },
  { value: 'loan.reject', label: 'Loan Rejected' },
  { value: 'loan.disburse', label: 'Loan Disbursed' },
  { value: 'loan.close', label: 'Loan Closed' },
  { value: 'loan.pre_closed', label: 'Loan Pre-Closed' },
  { value: 'loan.restructured', label: 'Loan Restructured' },
  { value: 'loan.write_off', label: 'Loan Written Off' },
  { value: 'loan.mark_default', label: 'Loan Marked Default' },
  { value: 'loan.defaulted', label: 'Loan Defaulted (Scheduled)' },
  { value: 'loan_schedule.overdue', label: 'Installment Overdue (Scheduled)' },
  { value: 'collection.record', label: 'Collection Recorded (API)' },
  { value: 'collection.recorded', label: 'Collection Recorded (Ledger)' },
  { value: 'collection.sync', label: 'Collections Synced' },
  { value: 'collection.reverse', label: 'Collection Reversed (API)' },
  { value: 'collection.reversed', label: 'Collection Reversed (Ledger)' },
  { value: 'collection.receipt', label: 'Collection Receipt Downloaded' },
  { value: 'cash_deposit.create', label: 'Cash Handover Created (API)' },
  { value: 'cash_deposit.verify', label: 'Cash Handover Verified (API)' },
  { value: 'cash_handover.recorded', label: 'Cash Handover Recorded (Ledger)' },
  { value: 'cash_handover.reviewed', label: 'Cash Handover Reviewed (Ledger)' },
  { value: 'approval.create', label: 'Approval Requested' },
  { value: 'approval.approve', label: 'Approval Approved' },
  { value: 'approval.reject', label: 'Approval Rejected' },
];

export const AUDIT_ENTITY_TYPE_OPTIONS: readonly AuditFilterOption[] = [
  { value: 'auth', label: 'Authentication' },
  { value: '2fa', label: 'Two-Factor Auth' },
  { value: 'organization', label: 'Organization' },
  { value: 'branch', label: 'Branch' },
  { value: 'staff', label: 'Staff' },
  { value: 'customer', label: 'Customer' },
  { value: 'customer_import', label: 'Customer Import' },
  { value: 'document', label: 'Document' },
  { value: 'loan_product', label: 'Loan Product' },
  { value: 'loan', label: 'Loan' },
  { value: 'LoanSchedule', label: 'Loan Schedule' },
  { value: 'collection', label: 'Collection' },
  { value: 'cash_deposit', label: 'Cash Handover' },
  { value: 'approval', label: 'Approval' },
];

export const AUDIT_PAGE_SIZE = 20;

export function buildAuditLogQueryParams(input: {
  action?: string;
  entityType?: string;
  page?: number;
  limit?: number;
}) {
  const params: Record<string, string | number> = {
    page: Math.max(1, Math.floor(input.page ?? 1)),
    limit: Math.max(1, Math.min(100, Math.floor(input.limit ?? AUDIT_PAGE_SIZE))),
  };
  if (input.action?.trim()) {
    params.action = input.action.trim();
  }
  if (input.entityType?.trim()) {
    params.entityType = input.entityType.trim();
  }
  return params;
}

export function resolveAuditTotalPages(
  meta?: { totalPages?: number | null } | null,
): number {
  const totalPages = Number(meta?.totalPages);
  if (!Number.isFinite(totalPages) || totalPages < 1) {
    return 1;
  }
  return Math.floor(totalPages);
}
