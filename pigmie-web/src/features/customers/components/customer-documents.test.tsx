import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { CustomerDocuments } from './customer-documents';
import type { DocumentRecord } from '../../documents/hooks/use-documents';

const mockUseDocuments = vi.fn();
const mockUseAuth = vi.fn();

vi.mock('@/shared/hooks/use-auth', () => ({
  useAuth: () => mockUseAuth(),
}));

vi.mock('../../documents/hooks/use-documents', async () => {
  const contract = await import('../../documents/lib/document-contract');
  return {
    getDocumentDisplayName: contract.getDocumentDisplayName,
    formatDocumentSize: contract.formatDocumentSize,
    useDocuments: (...args: unknown[]) => mockUseDocuments(...args),
    useUploadDocument: () => ({ mutateAsync: vi.fn(), isPending: false }),
    useDownloadDocument: () => ({ mutate: vi.fn(), isPending: false }),
    useDeleteDocument: () => ({ mutateAsync: vi.fn(), isPending: false }),
  };
});

const doc: DocumentRecord = {
  id: 'doc-1',
  documentType: 'kyc_id',
  filePath:
    'org-1/customer/cust-1/11111111-1111-4111-8111-111111111111-audit-kyc.png',
  fileSizeBytes: 68,
  createdAt: '2026-12-19T12:00:00.000Z',
};

describe('CustomerDocuments rendering and role gating', () => {
  it('shows upload, download, and delete controls with formatted filename and byte size for org_admin', () => {
    mockUseAuth.mockReturnValue({ user: { userType: 'staff', role: 'org_admin' } });
    mockUseDocuments.mockReturnValue({
      data: [doc],
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    });
    const html = renderToStaticMarkup(<CustomerDocuments customerId="cust-1" />);
    expect(html).toContain('Upload New Document');
    expect(html).toContain('audit-kyc.png');
    expect(html).toContain('68 B');
    expect(html).toContain('aria-label="Download audit-kyc.png"');
    expect(html).toContain('aria-label="Delete audit-kyc.png"');
  });

  it('hides delete control for agents while retaining upload and download', () => {
    mockUseAuth.mockReturnValue({ user: { userType: 'staff', role: 'agent' } });
    mockUseDocuments.mockReturnValue({
      data: [doc],
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    });
    const html = renderToStaticMarkup(<CustomerDocuments customerId="cust-1" />);
    expect(html).toContain('Upload New Document');
    expect(html).toContain('aria-label="Download audit-kyc.png"');
    expect(html).not.toContain('aria-label="Delete audit-kyc.png"');
  });

  it('hides upload and delete controls for accountants while rendering read-only error retry state', () => {
    mockUseAuth.mockReturnValue({ user: { userType: 'staff', role: 'accountant' } });
    mockUseDocuments.mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
      refetch: vi.fn(),
    });
    const html = renderToStaticMarkup(<CustomerDocuments customerId="cust-1" />);
    expect(html).not.toContain('Upload New Document');
    expect(html).toContain('Failed to load documents.');
    expect(html).toContain('Retry');
  });
});
