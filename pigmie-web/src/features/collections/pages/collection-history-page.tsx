import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiClient } from '@/shared/lib/api-client';
import { Card, CardContent, CardHeader } from '@/shared/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/shared/components/ui/table';
import { Badge } from '@/shared/components/ui/badge';
import { Input } from '@/shared/components/ui/input';
import { Button } from '@/shared/components/ui/button';
import { RoleGate } from '@/shared/components/auth/role-gate';
import { Calendar, Download, Undo } from 'lucide-react';
import { format } from 'date-fns';
import { toast } from 'sonner';

import { ReceiptModal, ReceiptCollection } from '../components/receipt-modal';
import { CollectionReversalDialog } from '../components/collection-reversal-dialog';

interface HistoryCollectionRow {
  id: string;
  loanId: string;
  amount: number | string;
  collectionDate?: string | null;
  collectedAt?: string | null;
  collectionMethod?: string | null;
  receiptNumber?: string | null;
  status?: string | null;
  customer?: {
    id?: string;
    fullName?: string | null;
    phone?: string | null;
  } | null;
  loan?: {
    id?: string;
    loanCode?: string | null;
  } | null;
  collectedBy?: {
    id?: string;
    fullName?: string | null;
  } | null;
}

function isReversibleCollection(status: string | null | undefined): boolean {
  const normalized = (status || '').toLowerCase();
  return normalized === 'recorded' || normalized === 'verified';
}

export function CollectionHistoryPage() {
  const [page, setPage] = useState(1);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [selectedReceipt, setSelectedReceipt] = useState<ReceiptCollection | null>(null);
  const [reversalCollectionId, setReversalCollectionId] = useState<string | null>(null);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['collections', 'history', page, dateFrom, dateTo],
    queryFn: () =>
      apiClient
        .get('/collections', {
          params: {
            page,
            limit: 20,
            ...(dateFrom ? { dateFrom } : {}),
            ...(dateTo ? { dateTo } : {}),
          },
        })
        .then((r) => r.data),
  });

  const collections: HistoryCollectionRow[] = data?.data || [];
  const meta = data?.meta || { totalPages: 1 };

  const handleDownloadReceipt = async (col: HistoryCollectionRow, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      const response = await apiClient.get(`/collections/${col.id}/receipt`, {
        responseType: 'blob',
      });
      const url = window.URL.createObjectURL(response.data);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `receipt-${col.receiptNumber || col.id}.pdf`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => window.URL.revokeObjectURL(url), 1000);
    } catch {
      toast.error('Failed to download receipt');
    }
  };

  const openReceipt = (col: HistoryCollectionRow) => {
    setSelectedReceipt({
      id: col.id,
      amount: Number(col.amount),
      state: col.status === 'reversed' ? 'reversed' : 'confirmed',
      collectionDate: col.collectionDate || col.collectedAt || '',
      collectionMethod: col.collectionMethod || 'cash',
      customerName: col.customer?.fullName || 'Unknown',
      customerPhone: col.customer?.phone || undefined,
      loanId: col.loan?.loanCode || col.loanId,
      receiptNumber: col.receiptNumber || undefined,
    });
  };

  return (
    <div className="container mx-auto p-4 max-w-6xl pb-24 space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-foreground">Collection History</h1>
          <p className="text-muted-foreground">View all past collections and receipts.</p>
        </div>
      </div>

      <Card className="glass border-border">
        <CardHeader className="pb-4">
          <div className="flex flex-col sm:flex-row gap-4 items-end">
            <div className="space-y-1">
              <label htmlFor="history-date-from" className="text-sm text-muted-foreground">
                From Date
              </label>
              <div className="relative">
                <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 z-10 w-4 h-4 text-foreground/60 pointer-events-none" />
                <Input
                  id="history-date-from"
                  type="date"
                  value={dateFrom}
                  onChange={(e) => {
                    setDateFrom(e.target.value);
                    setPage(1);
                  }}
                  className="pl-9 bg-background/50"
                />
              </div>
            </div>
            <div className="space-y-1">
              <label htmlFor="history-date-to" className="text-sm text-muted-foreground">
                To Date
              </label>
              <div className="relative">
                <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 z-10 w-4 h-4 text-foreground/60 pointer-events-none" />
                <Input
                  id="history-date-to"
                  type="date"
                  value={dateTo}
                  onChange={(e) => {
                    setDateTo(e.target.value);
                    setPage(1);
                  }}
                  className="pl-9 bg-background/50"
                />
              </div>
            </div>
            <Button
              variant="outline"
              onClick={() => {
                setDateFrom('');
                setDateTo('');
                setPage(1);
              }}
            >
              Clear Filters
            </Button>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="whitespace-nowrap">Receipt No.</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead>Customer</TableHead>
                  <TableHead>Agent</TableHead>
                  <TableHead>Method</TableHead>
                  <TableHead>Amount</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading ? (
                  <TableRow>
                    <TableCell colSpan={8} className="text-center py-8 text-muted-foreground">
                      Loading history...
                    </TableCell>
                  </TableRow>
                ) : isError ? (
                  <TableRow>
                    <TableCell colSpan={8} className="text-center py-8">
                      <div className="space-y-3" role="alert">
                        <p className="text-sm text-destructive">Failed to load collection history.</p>
                        <Button type="button" variant="outline" size="sm" onClick={() => void refetch()}>
                          Retry
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ) : collections.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={8} className="text-center py-8 text-muted-foreground">
                      No collections found.
                    </TableCell>
                  </TableRow>
                ) : (
                  collections.map((col) => {
                    const reversible = isReversibleCollection(col.status);
                    return (
                      <TableRow
                        key={col.id}
                        className="cursor-pointer hover:bg-muted/50"
                        onClick={() => openReceipt(col)}
                      >
                        <TableCell className="font-medium text-xs font-mono">
                          {col.receiptNumber || '-'}
                        </TableCell>
                        <TableCell>
                          {col.collectionDate
                            ? format(new Date(col.collectionDate), 'MMM dd, yyyy')
                            : '-'}
                        </TableCell>
                        <TableCell>{col.customer?.fullName || '-'}</TableCell>
                        <TableCell>{col.collectedBy?.fullName || '-'}</TableCell>
                        <TableCell className="capitalize">{col.collectionMethod || 'cash'}</TableCell>
                        <TableCell className="font-semibold text-emerald-700 dark:text-emerald-400">
                          ₹{Number(col.amount).toLocaleString('en-IN')}
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant="outline"
                            className={`capitalize ${
                              reversible
                                ? 'border-emerald-500/60 text-emerald-700 dark:text-emerald-400'
                                : col.status === 'reversed'
                                  ? 'border-rose-500/60 text-rose-700 dark:text-rose-400'
                                  : 'border-amber-500/60 text-amber-700 dark:text-amber-400'
                            }`}
                          >
                            {String(col.status || '').replace(/_/g, ' ')}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex justify-end items-center gap-1">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={(e) => handleDownloadReceipt(col, e)}
                            >
                              <Download className="w-4 h-4 mr-1.5" />
                              PDF
                            </Button>
                            <RoleGate allowedRoles={['org_admin', 'branch_manager']}>
                              {reversible && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="text-rose-700 dark:text-rose-400 hover:text-rose-800 dark:hover:text-rose-300 hover:bg-rose-500/10"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setReversalCollectionId(col.id);
                                  }}
                                >
                                  <Undo className="w-4 h-4 mr-1.5" />
                                  Reverse
                                </Button>
                              )}
                            </RoleGate>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </div>

          {meta.totalPages > 1 && (
            <div className="flex justify-between items-center p-4 border-t border-border">
              <Button variant="outline" disabled={page === 1} onClick={() => setPage((p) => p - 1)}>
                Previous
              </Button>
              <span className="text-sm text-muted-foreground">
                Page {page} of {meta.totalPages}
              </span>
              <Button
                variant="outline"
                disabled={page === meta.totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      <ReceiptModal
        open={!!selectedReceipt}
        onClose={() => setSelectedReceipt(null)}
        collection={selectedReceipt}
      />

      <CollectionReversalDialog
        collectionId={reversalCollectionId || ''}
        open={!!reversalCollectionId}
        onOpenChange={(open) => !open && setReversalCollectionId(null)}
      />
    </div>
  );
}
