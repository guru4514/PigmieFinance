import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/shared/lib/api-client';
import { toast } from 'sonner';
import {
  extractDocumentErrorMessage,
  formatDocumentSize,
  getDocumentDisplayName,
  isSafeSignedDocumentUrl,
  validateDocumentUploadFile,
  type Document,
  type DocumentRecord,
  type DocumentType,
  type EntityType,
} from '../lib/document-contract';

export {
  formatDocumentSize,
  getDocumentDisplayName,
  isSafeSignedDocumentUrl,
  validateDocumentUploadFile,
  type Document,
  type DocumentRecord,
  type DocumentType,
  type EntityType,
};

export const useDocuments = (entityType: EntityType, entityId: string) => {
  return useQuery<DocumentRecord[]>({
    queryKey: ['documents', entityType, entityId],
    queryFn: () => apiClient.get(`/documents/entity/${entityType}/${entityId}`).then((r) => r.data),
    enabled: !!entityId,
  });
};

export const useUploadDocument = (entityType: EntityType, entityId: string) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ file, documentType }: { file: File; documentType: DocumentType }) => {
      validateDocumentUploadFile(file);

      // 1. Get signed upload URL
      const { data: uploadInfo } = await apiClient.post('/documents/upload-url', {
        relatedEntityType: entityType,
        relatedEntityId: entityId,
        documentType,
        fileName: file.name,
        mimeType: file.type,
        fileSizeBytes: file.size,
      });

      // 2. Upload file directly to Supabase storage via PUT
      const uploadResponse = await fetch(uploadInfo.signedUrl, {
        method: 'PUT',
        body: file,
        headers: {
          'Content-Type': file.type,
        },
      });

      if (!uploadResponse.ok) {
        throw new Error('Failed to upload file to storage bucket');
      }

      // 3. Register document in the database
      const { data: document } = await apiClient.post('/documents', {
        relatedEntityType: entityType,
        relatedEntityId: entityId,
        documentType,
        filePath: uploadInfo.path,
        mimeType: file.type,
        fileSizeBytes: file.size,
      });

      return document as DocumentRecord;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['documents', entityType, entityId] });
      toast.success('Document uploaded successfully');
    },
    onError: (error: unknown) => {
      toast.error(extractDocumentErrorMessage(error, 'Failed to upload document'));
    },
  });
};

export const useDownloadDocument = () => {
  return useMutation({
    mutationFn: async (documentId: string) => {
      const { data } = await apiClient.get(`/documents/${documentId}/download-url`);
      return data.signedUrl as string;
    },
    onSuccess: (url) => {
      if (!isSafeSignedDocumentUrl(url)) {
        toast.error('Received an invalid document download URL');
        return;
      }
      window.open(url, '_blank', 'noopener,noreferrer');
    },
    onError: (error: unknown) => {
      toast.error(extractDocumentErrorMessage(error, 'Failed to download document'));
    },
  });
};

export const useDeleteDocument = (entityType: EntityType, entityId: string) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (documentId: string) => {
      const { data } = await apiClient.delete(`/documents/${documentId}`);
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['documents', entityType, entityId] });
      toast.success('Document deleted successfully');
    },
    onError: (error: unknown) => {
      toast.error(extractDocumentErrorMessage(error, 'Failed to delete document'));
    },
  });
};
