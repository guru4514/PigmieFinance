import { useState } from 'react';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/shared/components/ui/table';
import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/shared/components/ui/dropdown-menu';
import { MoreHorizontal, Undo, Receipt } from 'lucide-react';
import { useAuth } from '@/shared/hooks/use-auth';
import { CollectionReversalDialog } from './collection-reversal-dialog';
import { ReceiptModal, ReceiptCollection } from './receipt-modal';

export interface Collection {
  id: string;
  customerId: string;
  customerName: string;
  amount: number;
  status: 'recorded' | 'verified' | 'disputed' | 'reversed' | string;
  collectedAt?: string;
  createdAt?: string;
  loanId?: string;
  customerPhone?: string;
  collectionMethod?: string;
  receiptNumber?: string;
  outstandingBalance?: number;
}

interface CollectionsTableProps {
  collections: Collection[];
}

export function CollectionsTable({ collections }: CollectionsTableProps) {
  const { user } = useAuth();
  const [reversalCollectionId, setReversalCollectionId] = useState<string | null>(null);
  const [selectedReceipt, setSelectedReceipt] = useState<ReceiptCollection | null>(null);
  const [receiptModalOpen, setReceiptModalOpen] = useState(false);

  const canReverse =
    user?.userType === 'staff' && (user.role === 'org_admin' || user.role === 'branch_manager');

  const isCompleted = (status: string) => {
    const normalized = status.toLowerCase();
    return normalized === 'recorded' || normalized === 'verified';
  };

  return (
    <>
      <div className="rounded-md border border-border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>ID / Customer</TableHead>
              <TableHead>Amount</TableHead>
              <TableHead>Date</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {collections.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="text-center py-6 text-muted-foreground">
                  No collections found.
                </TableCell>
              </TableRow>
            ) : (
              collections.map((collection) => {
                const normalizedStatus = collection.status.toLowerCase();
                const completed = isCompleted(collection.status);
                const reversed = normalizedStatus === 'reversed';
                return (
                  <TableRow key={collection.id}>
                    <TableCell>
                      <div className="font-medium">{collection.customerName}</div>
                      <div className="text-xs text-muted-foreground">{collection.id.slice(0, 8)}</div>
                    </TableCell>
                    <TableCell>₹{(collection.amount || 0).toLocaleString()}</TableCell>
                    <TableCell>
                      {collection.collectedAt || collection.createdAt
                        ? new Date(collection.collectedAt || collection.createdAt!).toLocaleDateString()
                        : 'N/A'}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={completed ? 'default' : 'secondary'}
                        className={
                          completed
                            ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/30 border-emerald-500/30'
                            : reversed
                              ? 'bg-rose-500/20 text-rose-700 dark:text-rose-400 hover:bg-rose-500/30 border-rose-500/30'
                              : 'bg-amber-500/20 text-amber-700 dark:text-amber-400 hover:bg-amber-500/30 border-amber-500/30'
                        }
                      >
                        {collection.status.toUpperCase()}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" className="h-8 w-8 p-0">
                            <span className="sr-only">Open menu</span>
                            <MoreHorizontal className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuLabel>Actions</DropdownMenuLabel>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            onClick={() => {
                              setSelectedReceipt({
                                id: collection.id,
                                state: reversed ? 'reversed' : 'confirmed',
                                amount: collection.amount,
                                collectionDate:
                                  collection.collectedAt ||
                                  collection.createdAt ||
                                  new Date().toISOString(),
                                collectionMethod: collection.collectionMethod || 'cash',
                                customerName: collection.customerName,
                                customerPhone: collection.customerPhone,
                                loanId: collection.loanId || collection.id,
                                receiptNumber: collection.receiptNumber,
                              });
                              setReceiptModalOpen(true);
                            }}
                            className="cursor-pointer"
                          >
                            <Receipt className="mr-2 h-4 w-4" />
                            View Receipt
                          </DropdownMenuItem>
                          {canReverse && completed && (
                            <DropdownMenuItem
                              onClick={() => setReversalCollectionId(collection.id)}
                              className="text-destructive focus:text-destructive cursor-pointer"
                            >
                              <Undo className="mr-2 h-4 w-4" />
                              Reverse Collection
                            </DropdownMenuItem>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>

      <CollectionReversalDialog
        collectionId={reversalCollectionId || ''}
        open={!!reversalCollectionId}
        onOpenChange={(open) => !open && setReversalCollectionId(null)}
      />

      <ReceiptModal
        open={receiptModalOpen}
        onClose={() => setReceiptModalOpen(false)}
        collection={selectedReceipt}
      />
    </>
  );
}
