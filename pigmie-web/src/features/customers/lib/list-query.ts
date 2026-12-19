export type KycFilter =
  | 'all'
  | 'not_submitted'
  | 'submitted'
  | 'verified'
  | 'rejected';

export type ListAssignmentFilter = 'all' | 'my';

export interface CustomerListFilterState {
  page: number;
  search: string;
  kycStatus: KycFilter;
  branchId: string;
  filterMode: ListAssignmentFilter;
}

export interface LoanListFilterState {
  page: number;
  search: string;
  status?: string;
  filterMode: ListAssignmentFilter;
}

export interface CustomerListQueryParams {
  page: number;
  limit: number;
  search?: string;
  kycStatus?: Exclude<KycFilter, 'all'>;
  branchId?: string;
  agentId?: string;
}

export interface LoanListQueryParams {
  page: number;
  limit: number;
  search?: string;
  status?: string;
  agentId?: string;
}

export interface BuildCustomerListParamsInput {
  page?: number;
  limit?: number;
  search?: string;
  kycStatus?: KycFilter;
  branchId?: string;
  filterMode?: ListAssignmentFilter;
  currentUserId?: string;
}

export interface BuildLoanListParamsInput {
  page?: number;
  limit?: number;
  search?: string;
  status?: string;
  filterMode?: ListAssignmentFilter;
  currentUserId?: string;
}

export const DEFAULT_LIST_PAGE_SIZE = 20;

function normalizePage(page?: number): number {
  if (typeof page !== 'number' || !Number.isFinite(page) || page < 1) {
    return 1;
  }
  return Math.floor(page);
}

function normalizeLimit(limit?: number): number {
  if (typeof limit !== 'number' || !Number.isFinite(limit) || limit < 1) {
    return DEFAULT_LIST_PAGE_SIZE;
  }
  return Math.min(100, Math.floor(limit));
}

/** Build sanitized server query params for GET /customers. */
export function buildCustomerListParams(
  input: BuildCustomerListParamsInput = {},
): CustomerListQueryParams {
  const params: CustomerListQueryParams = {
    page: normalizePage(input.page),
    limit: normalizeLimit(input.limit),
  };
  const trimmedSearch = input.search?.trim();
  if (trimmedSearch) {
    params.search = trimmedSearch;
  }
  if (input.kycStatus && input.kycStatus !== 'all') {
    params.kycStatus = input.kycStatus;
  }
  const trimmedBranchId = input.branchId?.trim();
  if (trimmedBranchId && trimmedBranchId !== 'all') {
    params.branchId = trimmedBranchId;
  }
  if (input.filterMode === 'my' && input.currentUserId?.trim()) {
    params.agentId = input.currentUserId.trim();
  }
  return params;
}

/** Build sanitized server query params for GET /loans. */
export function buildLoanListParams(
  input: BuildLoanListParamsInput = {},
): LoanListQueryParams {
  const params: LoanListQueryParams = {
    page: normalizePage(input.page),
    limit: normalizeLimit(input.limit),
  };
  const trimmedSearch = input.search?.trim();
  if (trimmedSearch) {
    params.search = trimmedSearch;
  }
  if (input.status && input.status !== 'all') {
    params.status = input.status;
  }
  if (input.filterMode === 'my' && input.currentUserId?.trim()) {
    params.agentId = input.currentUserId.trim();
  }
  return params;
}

/** Apply a filter change and reset pagination back to page 1. */
export function applyListFilterChange<T extends { page: number }>(
  state: T,
  patch: Partial<Omit<T, 'page'>>,
): T {
  return {
    ...state,
    ...patch,
    page: 1,
  };
}
