import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { ApprovalCard } from './approval-card';
import type { ApprovalRequest } from '../lib/approval-contract';

const baseRequest: ApprovalRequest = {
  id: '00000000-0000-4000-8000-000000000001',
  actionType: 'reverse_collection',
  entityType: 'collection',
  entityId: '00000000-0000-4000-8000-000000000002',
  status: 'pending',
  reason: 'Duplicate cash entry',
  payload: {},
  submittedById: 'staff-submitter',
  submittedBy: { id: 'staff-submitter', fullName: 'Agent Alpha' },
  createdAt: '2026-12-19T12:00:00.000Z',
};

describe('ApprovalCard rendering', () => {
  it('renders Approve and Reject buttons for eligible reviewers on other staff requests', () => {
    const html = renderToStaticMarkup(
      <ApprovalCard
        request={baseRequest}
        currentUserId="staff-reviewer"
        canReview
      />,
    );
    expect(html).toContain('Reverse Collection');
    expect(html).toContain('Approve');
    expect(html).toContain('Reject');
    expect(html).toContain('Duplicate cash entry');
    expect(html).not.toContain('Submitted by you');
  });

  it('locks self-review when the current user submitted the approval request', () => {
    const html = renderToStaticMarkup(
      <ApprovalCard
        request={baseRequest}
        currentUserId="staff-submitter"
        canReview
      />,
    );
    expect(html).toContain('Submitted by you');
    expect(html).not.toContain('>Approve<');
    expect(html).not.toContain('>Reject<');
  });

  it('renders readable light and dark mode rejection note classes and reviewed actor', () => {
    const rejected: ApprovalRequest = {
      ...baseRequest,
      status: 'rejected',
      reviewedBy: { id: 'staff-reviewer', fullName: 'Org Admin' },
      reviewNote: 'Verified deposit slip matches',
    };
    const html = renderToStaticMarkup(
      <ApprovalCard request={rejected} currentUserId="staff-reviewer" canReview />,
    );
    expect(html).toContain('REJECTED');
    expect(html).toContain('Org Admin');
    expect(html).toContain('Verified deposit slip matches');
    expect(html).toContain('text-red-700');
    expect(html).toContain('dark:text-red-400');
    expect(html).not.toContain('>Approve<');
  });
});
