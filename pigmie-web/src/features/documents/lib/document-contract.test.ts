import { describe, expect, it } from 'vitest';
import {
  extractDocumentErrorMessage,
  formatDocumentSize,
  getDocumentDisplayName,
  isSafeSignedDocumentUrl,
  MAX_DOCUMENT_BYTES,
  validateDocumentUploadFile,
} from './document-contract';

describe('document contracts', () => {
  it('derives clean filename from filePath by stripping directory prefix and UUID prefix', () => {
    expect(
      getDocumentDisplayName({
        filePath:
          '11111111-1111-4111-8111-111111111111/customer/22222222-2222-4222-8222-222222222222/33333333-3333-4333-8333-333333333333-aadhaar-front.png',
        documentType: 'kyc_id',
      }),
    ).toBe('aadhaar-front.png');

    expect(
      getDocumentDisplayName({
        filePath: 'org/loan/id/agreement.pdf',
        documentType: 'loan_agreement',
      }),
    ).toBe('agreement.pdf');
  });

  it('falls back to readable documentType when filePath is missing', () => {
    expect(
      getDocumentDisplayName({
        filePath: null,
        documentType: 'kyc_address',
      }),
    ).toBe('kyc address');
  });

  it('formats fileSizeBytes cleanly for both numbers and BigInt-serialized strings without 0 KB bug', () => {
    expect(formatDocumentSize(512)).toBe('512 B');
    expect(formatDocumentSize('512')).toBe('512 B');
    expect(formatDocumentSize(2048)).toBe('2 KB');
    expect(formatDocumentSize('15360')).toBe('15 KB');
    expect(formatDocumentSize(1572864)).toBe('1.5 MB');
    expect(formatDocumentSize(0)).toBe('0 B');
    expect(formatDocumentSize(null)).toBeNull();
    expect(formatDocumentSize(undefined)).toBeNull();
    expect(formatDocumentSize('not-a-number')).toBeNull();
  });

  it('validates uploaded document MIME types and size bounds', () => {
    expect(() =>
      validateDocumentUploadFile({ type: 'application/pdf', size: MAX_DOCUMENT_BYTES }),
    ).not.toThrow();
    expect(() =>
      validateDocumentUploadFile({ type: 'image/svg+xml', size: 1024 }),
    ).toThrow('PNG, JPEG, WebP');
    expect(() =>
      validateDocumentUploadFile({ type: 'image/png', size: MAX_DOCUMENT_BYTES + 1 }),
    ).toThrow('10 MB');
  });

  it('validates signed document URLs allow only http(s) protocols and extracts API errors', () => {
    expect(
      isSafeSignedDocumentUrl('https://example.supabase.co/storage/v1/object/sign/doc.pdf?token=abc'),
    ).toBe(true);
    expect(
      isSafeSignedDocumentUrl('http://127.0.0.1:54321/storage/v1/object/sign/doc.pdf'),
    ).toBe(true);
    expect(isSafeSignedDocumentUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeSignedDocumentUrl('not-a-url')).toBe(false);

    expect(
      extractDocumentErrorMessage(
        { response: { data: { error: { message: 'Document access is not permitted' } } } },
        'Fallback',
      ),
    ).toBe('Document access is not permitted');
  });
});
