export type DocumentType = 'kyc_id' | 'kyc_photo' | 'kyc_address' | 'loan_agreement' | 'other';
export type EntityType = 'customer' | 'loan';

export interface DocumentRecord {
  id: string;
  organizationId?: string;
  relatedEntityType?: EntityType | 'collection';
  relatedEntityId?: string;
  documentType: string;
  filePath?: string | null;
  fileSizeBytes?: number | string | null;
  mimeType?: string | null;
  uploadedById?: string | null;
  createdAt: string;
  uploadedBy?: { id: string; fullName: string } | null;
  // Optional legacy/client fallback fields
  originalName?: string | null;
  size?: number | string | null;
}

export type Document = DocumentRecord;

const UUID_PREFIX_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}-(.+)$/i;

export const ALLOWED_DOCUMENT_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'application/pdf',
]);
export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;

export function extractDocumentErrorMessage(error: unknown, fallback: string): string {
  if (typeof error === 'object' && error !== null && 'response' in error) {
    const data = (
      error as {
        response?: {
          data?: { error?: { message?: unknown }; message?: unknown };
        };
      }
    ).response?.data;
    const msg = data?.error?.message ?? data?.message;
    if (typeof msg === 'string' && msg.trim()) return msg;
    if (Array.isArray(msg)) {
      const parts = msg.filter(
        (item): item is string => typeof item === 'string' && item.trim().length > 0,
      );
      if (parts.length > 0) return parts.join(', ');
    }
  }
  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }
  return fallback;
}

/**
 * Validates an uploaded document file before requesting a signed upload URL.
 */
export function validateDocumentUploadFile(file: { type: string; size: number }): void {
  if (!ALLOWED_DOCUMENT_MIME_TYPES.has(file.type)) {
    throw new Error('Documents must be a PNG, JPEG, WebP image or PDF file.');
  }
  if (!Number.isFinite(file.size) || file.size <= 0 || file.size > MAX_DOCUMENT_BYTES) {
    throw new Error('Document size must be between 1 byte and 10 MB.');
  }
}

/**
 * Derives a clean, human-readable filename from a stored Document record.
 * Backend stores `filePath` (`<orgId>/<entityType>/<entityId>/<uuid>-<fileName>`),
 * not `originalName`.
 */
export function getDocumentDisplayName(
  doc: Pick<DocumentRecord, 'filePath' | 'documentType' | 'originalName'>,
): string {
  const legacyName = doc.originalName?.trim();
  if (legacyName) {
    return legacyName;
  }

  const rawPath = doc.filePath?.trim();
  if (rawPath) {
    const normalized = rawPath.replace(/\\/g, '/');
    const lastSegment = normalized.split('/').filter(Boolean).pop() ?? '';
    if (lastSegment) {
      const match = UUID_PREFIX_RE.exec(lastSegment);
      const cleanName = (match ? match[1] : lastSegment).trim();
      if (cleanName) {
        return cleanName;
      }
    }
  }

  const typeLabel = doc.documentType?.trim();
  return typeLabel ? typeLabel.replace(/_/g, ' ') : 'Document';
}

/**
 * Formats document byte size cleanly from `fileSizeBytes` (number | string | null).
 * Avoids the `0 KB` bug for sub-1KB files while returning null when size is absent.
 */
export function formatDocumentSize(
  fileSizeBytes: number | string | null | undefined,
): string | null {
  if (fileSizeBytes === null || fileSizeBytes === undefined || fileSizeBytes === '') {
    return null;
  }
  const bytes = typeof fileSizeBytes === 'string' ? Number(fileSizeBytes.trim()) : fileSizeBytes;
  if (!Number.isFinite(bytes) || bytes < 0) {
    return null;
  }
  if (bytes === 0) {
    return '0 B';
  }
  if (bytes < 1024) {
    return `${Math.round(bytes)} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Validates that a signed download URL uses http(s) before opening with `noopener,noreferrer`.
 */
export function isSafeSignedDocumentUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}
