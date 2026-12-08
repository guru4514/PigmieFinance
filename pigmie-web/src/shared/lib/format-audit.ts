const KNOWN_ACTIONS: Record<string, string> = {
  'organization.create': 'Organization Created',
  'organization.update': 'Organization Updated',
  'branch.create': 'Branch Created',
  'branch.update': 'Branch Updated',
  'loan_product.create': 'Loan Product Created',
  'loan_product.update': 'Loan Product Updated',
  'loan_product.delete': 'Loan Product Deleted',
  'customer.create': 'Customer Created',
  'customer.update': 'Customer Updated',
  'customer.delete': 'Customer Deleted',
  'customer.import': 'Contacts Imported',
  'loan.create': 'Loan Created',
  'loan.approve': 'Loan Approved',
  'loan.reject': 'Loan Rejected',
  'loan.disburse': 'Loan Disbursed',
  'loan.close': 'Loan Closed',
  'loan.preclose': 'Loan Pre-Closed',
  'loan.write_off': 'Loan Written Off',
  'loan.mark_default': 'Loan Marked Default',
  'collection.create': 'Collection Recorded',
  'collection.reverse': 'Collection Reversed',
  'staff.create': 'Staff Added',
  'staff.update': 'Staff Updated',
  'cash_deposit.create': 'Cash Handover Recorded',
  'cash_deposit.verify': 'Cash Handover Verified',
};

const KNOWN_ENTITIES: Record<string, string> = {
  organization: 'Organization',
  branch: 'Branch',
  loan_product: 'Loan Product',
  customer: 'Customer',
  loan: 'Loan',
  collection: 'Collection',
  staff: 'Staff',
  cash_deposit: 'Cash Handover',
  approval_request: 'Approval Request',
};

function humanizeToken(raw: string): string {
  return raw
    .replace(/[._]+/g, ' ')
    .trim()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

/** Format raw audit event strings like `loan.create` into readable labels. */
export function formatAuditAction(action?: string | null): string {
  if (!action) return 'Unknown Action';
  const normalized = action.trim().toLowerCase();
  return KNOWN_ACTIONS[normalized] ?? humanizeToken(action);
}

/** Format raw audit entity types like `loan_product` into readable labels. */
export function formatAuditEntityType(entityType?: string | null): string {
  if (!entityType) return 'Record';
  const normalized = entityType.trim().toLowerCase();
  return KNOWN_ENTITIES[normalized] ?? humanizeToken(entityType);
}
