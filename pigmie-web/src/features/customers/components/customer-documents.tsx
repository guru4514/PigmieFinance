import React, { useRef, useState } from 'react';
import {
  useDocuments,
  useUploadDocument,
  useDownloadDocument,
  useDeleteDocument,
  getDocumentDisplayName,
  formatDocumentSize,
  DocumentType,
  DocumentRecord,
} from '../../documents/hooks/use-documents';
import { Card, CardContent } from '@/shared/components/ui/card';
import { Button } from '@/shared/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/shared/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/components/ui/select';
import { RoleGate } from '@/shared/components/auth/role-gate';
import { FileText, UploadCloud, Download, Trash2, Loader2, FileIcon } from 'lucide-react';
import { LoadingSpinner } from '@/shared/components/ui/loading-spinner';

export function CustomerDocuments({ customerId }: { customerId: string }) {
  const { data: documents, isLoading, isError, refetch } = useDocuments('customer', customerId);
  const uploadDoc = useUploadDocument('customer', customerId);
  const downloadDoc = useDownloadDocument();
  const deleteDoc = useDeleteDocument('customer', customerId);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedType, setSelectedType] = useState<DocumentType>('kyc_id');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [docPendingDelete, setDocPendingDelete] = useState<DocumentRecord | null>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      setSelectedFile(e.target.files[0]);
    }
  };

  const handleUpload = async () => {
    if (!selectedFile) return;
    try {
      await uploadDoc.mutateAsync({ file: selectedFile, documentType: selectedType });
      setSelectedFile(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    } catch {
      console.error('Upload failed.');
    }
  };

  const handleConfirmDelete = async () => {
    if (!docPendingDelete) return;
    try {
      await deleteDoc.mutateAsync(docPendingDelete.id);
      setDocPendingDelete(null);
    } catch {
      // Error toast is surfaced by useDeleteDocument
    }
  };

  return (
    <div className="space-y-6">
      <RoleGate allowedRoles={['org_admin', 'branch_manager', 'agent']}>
        <Card className="bg-card border-border">
          <CardContent className="p-6">
            <h3 className="text-lg font-medium text-foreground mb-4">Upload New Document</h3>
            <div className="flex flex-col md:flex-row gap-4 items-end">
              <div className="space-y-2 flex-1 w-full">
                <label htmlFor="customer-document-type" className="text-sm text-muted-foreground">
                  Document Type
                </label>
                <Select value={selectedType} onValueChange={(val) => setSelectedType(val as DocumentType)}>
                  <SelectTrigger id="customer-document-type" className="bg-muted border-border">
                    <SelectValue placeholder="Select type" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="kyc_id">ID Proof (Aadhar/Passport)</SelectItem>
                    <SelectItem value="kyc_address">Address Proof (Utility Bill)</SelectItem>
                    <SelectItem value="kyc_photo">Photograph</SelectItem>
                    <SelectItem value="loan_agreement">Loan Agreement</SelectItem>
                    <SelectItem value="other">Other Document</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2 flex-1 w-full">
                <label htmlFor="customer-document-file" className="text-sm text-muted-foreground">
                  Select File
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="customer-document-file"
                    type="file"
                    ref={fileInputRef}
                    onChange={handleFileChange}
                    className="hidden"
                    accept="image/png,image/jpeg,image/webp,application/pdf"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    className="w-full bg-muted border-border justify-start truncate"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <UploadCloud className="w-4 h-4 mr-2 text-muted-foreground shrink-0" />
                    <span className="truncate">{selectedFile ? selectedFile.name : 'Choose file...'}</span>
                  </Button>
                </div>
              </div>

              <Button
                type="button"
                className="bg-primary hover:bg-primary/90 text-primary-foreground"
                disabled={!selectedFile || uploadDoc.isPending}
                onClick={handleUpload}
              >
                {uploadDoc.isPending ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" /> Uploading...
                  </>
                ) : (
                  'Upload'
                )}
              </Button>
            </div>
          </CardContent>
        </Card>
      </RoleGate>

      <Card className="bg-card border-border">
        <CardContent className="p-0">
          {isLoading ? (
            <div className="p-12 flex justify-center">
              <LoadingSpinner className="w-6 h-6 text-primary" />
            </div>
          ) : isError ? (
            <div className="p-8 text-center space-y-3" role="alert">
              <p className="text-sm text-destructive">Failed to load documents.</p>
              <Button type="button" variant="outline" size="sm" onClick={() => void refetch()}>
                Retry
              </Button>
            </div>
          ) : !documents || documents.length === 0 ? (
            <div className="p-12 text-center text-muted-foreground">
              <FileText className="w-12 h-12 mx-auto mb-4 opacity-50" />
              <p>No documents uploaded yet.</p>
            </div>
          ) : (
            <div className="divide-y divide-border">
              {documents.map((doc) => {
                const displayName = getDocumentDisplayName(doc);
                const sizeLabel = formatDocumentSize(doc.fileSizeBytes ?? doc.size);
                return (
                  <div
                    key={doc.id}
                    className="p-4 flex items-center justify-between gap-4 hover:bg-muted/60 transition-colors"
                  >
                    <div className="flex items-center gap-4 min-w-0">
                      <div className="p-2 bg-muted rounded-lg shrink-0">
                        <FileIcon className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-foreground truncate">{displayName}</p>
                        <p className="text-xs text-muted-foreground capitalize">
                          {doc.documentType.replace(/_/g, ' ')}
                          {sizeLabel ? ` • ${sizeLabel}` : ''}
                          {' • '}
                          {new Date(doc.createdAt).toLocaleDateString()}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`Download ${displayName}`}
                        title={`Download ${displayName}`}
                        className="text-muted-foreground hover:text-foreground hover:bg-muted"
                        onClick={() => downloadDoc.mutate(doc.id)}
                        disabled={downloadDoc.isPending}
                      >
                        <Download className="w-4 h-4" />
                      </Button>
                      <RoleGate allowedRoles={['org_admin', 'branch_manager']}>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`Delete ${displayName}`}
                          title={`Delete ${displayName}`}
                          className="text-muted-foreground hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10"
                          onClick={() => setDocPendingDelete(doc)}
                          disabled={deleteDoc.isPending}
                        >
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      </RoleGate>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog
        open={!!docPendingDelete}
        onOpenChange={(open) => {
          if (!open && !deleteDoc.isPending) {
            setDocPendingDelete(null);
          }
        }}
      >
        <DialogContent className="sm:max-w-[425px] bg-card border-border text-foreground">
          <DialogHeader>
            <DialogTitle>Delete Document</DialogTitle>
            <DialogDescription>
              Are you sure you want to delete{' '}
              <span className="font-medium text-foreground">
                {docPendingDelete ? getDocumentDisplayName(docPendingDelete) : 'this document'}
              </span>
              ? This action cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setDocPendingDelete(null)}
              disabled={deleteDoc.isPending}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={handleConfirmDelete}
              disabled={deleteDoc.isPending}
            >
              {deleteDoc.isPending ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" /> Deleting...
                </>
              ) : (
                'Delete'
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
