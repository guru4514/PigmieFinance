import { describe, expect, it } from 'vitest';
import {
  applyListFilterChange,
  buildCustomerListParams,
  buildLoanListParams,
  type CustomerListFilterState,
} from './list-query';

describe('server-backed customer and loan list query builders', () => {
  it('builds customer list query params omitting empty search and "all" filters', () => {
    expect(
      buildCustomerListParams({
        page: 1,
        search: '   ',
        kycStatus: 'all',
        filterMode: 'all',
        currentUserId: 'staff-1',
      }),
    ).toEqual({
      page: 1,
      limit: 20,
    });
  });

  it('includes trimmed search, kycStatus, branchId, page, and agentId when filterMode is my', () => {
    expect(
      buildCustomerListParams({
        page: 3,
        limit: 25,
        search: '  Kumari  ',
        kycStatus: 'verified',
        branchId: 'branch-9',
        filterMode: 'my',
        currentUserId: 'agent-42',
      }),
    ).toEqual({
      page: 3,
      limit: 25,
      search: 'Kumari',
      kycStatus: 'verified',
      branchId: 'branch-9',
      agentId: 'agent-42',
    });
  });

  it('builds loan list params with trimmed search, page, status, and agentId', () => {
    expect(
      buildLoanListParams({
        page: 2,
        search: ' LN-101 ',
        status: 'defaulted',
        filterMode: 'my',
        currentUserId: 'agent-7',
      }),
    ).toEqual({
      page: 2,
      limit: 20,
      search: 'LN-101',
      status: 'defaulted',
      agentId: 'agent-7',
    });

    expect(
      buildLoanListParams({
        page: 0,
        search: '',
        status: 'all',
        filterMode: 'all',
        currentUserId: 'agent-7',
      }),
    ).toEqual({
      page: 1,
      limit: 20,
    });
  });

  it('resets page back to 1 whenever search, kycStatus, branchId, status, or assignment filter changes', () => {
    const initialCustomerState: CustomerListFilterState = {
      page: 4,
      search: '',
      kycStatus: 'all',
      branchId: 'all',
      filterMode: 'all',
    };

    expect(
      applyListFilterChange(initialCustomerState, { search: 'asha' }),
    ).toEqual({
      page: 1,
      search: 'asha',
      kycStatus: 'all',
      branchId: 'all',
      filterMode: 'all',
    });

    expect(
      applyListFilterChange(initialCustomerState, { kycStatus: 'submitted' }),
    ).toEqual({
      page: 1,
      search: '',
      kycStatus: 'submitted',
      branchId: 'all',
      filterMode: 'all',
    });

    expect(
      applyListFilterChange(initialCustomerState, { branchId: 'branch-2' }),
    ).toEqual({
      page: 1,
      search: '',
      kycStatus: 'all',
      branchId: 'branch-2',
      filterMode: 'all',
    });

    expect(
      applyListFilterChange(initialCustomerState, { filterMode: 'my' }),
    ).toEqual({
      page: 1,
      search: '',
      kycStatus: 'all',
      branchId: 'all',
      filterMode: 'my',
    });
  });
});
