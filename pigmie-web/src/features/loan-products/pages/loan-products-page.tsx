import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useLoanProducts, useUpdateLoanProduct } from '../hooks/use-loan-products';
import { Card, CardHeader, CardTitle, CardContent } from '@/shared/components/ui/card';
import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import { LoadingSpinner } from '@/shared/components/ui/loading-spinner';
import { Plus, Percent, Clock, IndianRupee, AlertCircle, Search } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/shared/components/ui/dialog';
import { Input } from '@/shared/components/ui/input';
import { RoleGate } from '@/shared/components/auth/role-gate';
import { useTranslation } from 'react-i18next';
import {
  buildLoanProductUpdatePayload,
  formatCollectionFrequency,
  formatInterestType,
  formatProductCurrency,
  formatProductTenureRange,
  type LoanProduct,
} from '../lib/loan-product-contract';

const ProductCard = ({ product }: { product: LoanProduct }) => {
  const { t } = useTranslation();
  const [showEdit, setShowEdit] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const [editError, setEditError] = useState('');

  const updateProduct = useUpdateLoanProduct();
  const [editForm, setEditForm] = useState({
    name: product.name,
    isActive: product.isActive,
  });

  const openEditDialog = () => {
    setEditForm({ name: product.name, isActive: product.isActive });
    setEditError('');
    setShowEdit(true);
  };

  const handleUpdate = () => {
    try {
      const payload = buildLoanProductUpdatePayload(editForm);
      setEditError('');
      updateProduct.mutate(
        { id: product.id, data: payload },
        {
          onSuccess: () => setShowEdit(false),
        },
      );
    } catch {
      setEditError('Product name is required.');
    }
  };

  const hasFees =
    (product.processingFee ?? 0) > 0 || (product.lateFeeValue ?? 0) > 0;

  const detailRows = [
    { label: 'Product Name', value: product.name },
    { label: 'Status', value: product.isActive ? 'Active' : 'Inactive' },
    { label: 'Interest Type', value: formatInterestType(product.interestType) },
    { label: 'Interest Rate', value: `${product.interestRateAnnual}% p.a.` },
    {
      label: 'Collection Frequency',
      value: formatCollectionFrequency(product.collectionFrequency),
    },
    {
      label: 'Loan Amount Range',
      value: `${formatProductCurrency(product.minAmount)} – ${formatProductCurrency(product.maxAmount)}`,
    },
    {
      label: 'Tenure Range',
      value: formatProductTenureRange(
        product.minTenure,
        product.maxTenure,
        product.collectionFrequency,
      ),
    },
    {
      label: 'Processing Fee',
      value: formatProductCurrency(product.processingFee ?? 0),
    },
    {
      label: 'Late Fee',
      value:
        (product.lateFeeValue ?? 0) > 0
          ? product.lateFeeType === 'percentage'
            ? `${product.lateFeeValue}%`
            : formatProductCurrency(product.lateFeeValue ?? 0)
          : '₹0 (None)',
    },
    {
      label: 'Fee Policy',
      value: hasFees
        ? 'Legacy fee terms configured'
        : 'Zero-fee policy (fees disabled until versioned fee accounting)',
    },
  ];

  return (
    <>
      <Card className="bg-card border-border backdrop-blur-sm overflow-hidden hover:border-primary/50 transition-colors">
        <CardHeader className="pb-4">
          <div className="flex justify-between items-start gap-3">
            <CardTitle className="text-xl text-foreground">{product.name}</CardTitle>
            <Badge
              variant={product.isActive ? 'default' : 'secondary'}
              className={
                product.isActive
                  ? 'bg-emerald-500/10 text-emerald-500 hover:bg-emerald-500/20'
                  : 'bg-muted text-muted-foreground'
              }
            >
              {product.isActive ? 'Active' : 'Inactive'}
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground mt-2">
            {formatInterestType(product.interestType)} •{' '}
            {formatCollectionFrequency(product.collectionFrequency)}
          </p>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            <div className="flex items-center justify-between text-sm">
              <div className="flex items-center text-muted-foreground gap-2">
                <IndianRupee className="w-4 h-4" /> Amount Range
              </div>
              <span className="font-medium text-foreground">
                {formatProductCurrency(product.minAmount)} –{' '}
                {formatProductCurrency(product.maxAmount)}
              </span>
            </div>
            <div className="flex items-center justify-between text-sm">
              <div className="flex items-center text-muted-foreground gap-2">
                <Percent className="w-4 h-4" /> Interest Rate
              </div>
              <span className="font-medium text-foreground">
                {product.interestRateAnnual}% p.a.
              </span>
            </div>
            <div className="flex items-center justify-between text-sm">
              <div className="flex items-center text-muted-foreground gap-2">
                <Clock className="w-4 h-4" /> Tenure
              </div>
              <span className="font-medium text-foreground">
                {formatProductTenureRange(
                  product.minTenure,
                  product.maxTenure,
                  product.collectionFrequency,
                )}
              </span>
            </div>
          </div>
          <div className="mt-6 pt-4 border-t border-border/50 flex gap-3">
            <RoleGate allowedRoles={['org_admin']}>
              <Button
                onClick={openEditDialog}
                variant="outline"
                className="w-full border-border text-foreground/80 hover:bg-muted hover:text-foreground"
              >
                {t('nav.edit')}
              </Button>
            </RoleGate>
            <Button
              onClick={() => setShowDetails(true)}
              variant="outline"
              className="w-full border-border text-foreground/80 hover:bg-muted hover:text-foreground"
            >
              Details
            </Button>
          </div>
        </CardContent>
      </Card>

      <Dialog open={showEdit} onOpenChange={setShowEdit}>
        <DialogContent className="sm:max-w-[425px] bg-card border-border text-foreground">
          <DialogHeader>
            <DialogTitle>Edit Loan Product</DialogTitle>
          </DialogHeader>
          <div className="py-4 space-y-4">
            <div className="space-y-2">
              <label className="text-sm font-medium text-foreground/80">
                {t('staff.name')}
              </label>
              <Input
                value={editForm.name}
                onChange={(e) =>
                  setEditForm({ ...editForm, name: e.target.value })
                }
                className="bg-card border-border text-foreground"
              />
              {editError && (
                <p className="text-sm text-destructive">{editError}</p>
              )}
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium text-foreground/80">
                {t('branches.status')}
              </label>
              <select
                value={editForm.isActive ? 'true' : 'false'}
                onChange={(e) =>
                  setEditForm({
                    ...editForm,
                    isActive: e.target.value === 'true',
                  })
                }
                className="w-full p-2 bg-card border border-border text-foreground rounded-md"
              >
                <option value="true">Active</option>
                <option value="false">Inactive</option>
              </select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setShowEdit(false)}>
              {t('nav.cancel')}
            </Button>
            <Button
              onClick={handleUpdate}
              disabled={updateProduct.isPending}
              className="bg-primary text-primary-foreground"
            >
              {updateProduct.isPending ? (
                <LoadingSpinner className="w-4 h-4" />
              ) : (
                'Save'
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={showDetails} onOpenChange={setShowDetails}>
        <DialogContent className="sm:max-w-[460px] bg-card border-border text-foreground">
          <DialogHeader>
            <DialogTitle>Product Details</DialogTitle>
          </DialogHeader>
          <div className="py-4 space-y-3">
            {detailRows.map((row) => (
              <div
                key={row.label}
                className="flex justify-between gap-4 border-b border-border pb-2 text-sm"
              >
                <span className="text-muted-foreground whitespace-nowrap shrink-0">{row.label}</span>
                <span className="text-foreground font-medium text-right">
                  {row.value}
                </span>
              </div>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
};

export const LoanProductsPage = () => {
  const { t } = useTranslation();
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [page, setPage] = useState(1);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch((prev) => {
        if (prev !== searchInput) setPage(1);
        return searchInput;
      });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const {
    data: productsResponse,
    isLoading,
    isFetching,
    isError,
  } = useLoanProducts({
    page,
    limit: 12,
    search: search.trim() || undefined,
    isActive: statusFilter === 'all' ? undefined : statusFilter === 'active',
  });
  const products = productsResponse?.data || [];
  const totalPages = Math.max(1, Number(productsResponse?.meta?.totalPages) || 1);
  const totalCount =
    typeof productsResponse?.meta?.total === 'number'
      ? productsResponse.meta.total
      : products.length;

  if (isLoading) {
    return (
      <div className="flex h-full items-center justify-center min-h-[400px]">
        <LoadingSpinner className="w-8 h-8 text-primary" />
      </div>
    );
  }

  if (isError) {
    return (
      <div className="p-6">
        <Card className="bg-card border-border">
          <CardContent className="p-8 text-center space-y-2">
            <AlertCircle className="w-10 h-10 text-destructive mx-auto" />
            <p className="font-medium text-foreground">
              Unable to load loan products
            </p>
            <p className="text-sm text-muted-foreground">
              Please refresh the page or check your connection.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6 p-2 sm:p-6">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-foreground">
            {t('loanProducts.title')}
          </h1>
          <p className="text-muted-foreground mt-1">
            Manage available loan products and terms.
          </p>
        </div>
        <RoleGate allowedRoles={['org_admin']}>
          <Button className="bg-primary hover:bg-primary/90 text-primary-foreground gap-2" asChild>
            <Link to="/app/loan-products/new">
              <Plus className="w-4 h-4" /> Create Product
            </Link>
          </Button>
        </RoleGate>
      </div>

      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 bg-card p-4 rounded-lg border border-border">
        <div className="relative flex-1 min-w-0">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            placeholder="Search loan products..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            className="pl-9 bg-muted border-border text-foreground w-full sm:max-w-sm"
          />
        </div>
        <select
          aria-label="Filter loan products by status"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value as 'all' | 'active' | 'inactive');
            setPage(1);
          }}
          className="bg-muted border border-border text-foreground rounded-md px-3 py-2 text-sm whitespace-nowrap"
        >
          <option value="all">All Statuses</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
        </select>
      </div>

      {products.length === 0 ? (
        <Card className="bg-card border-border">
          <CardContent className="p-8 text-center text-muted-foreground">
            {search.trim() || statusFilter !== 'all'
              ? 'No loan products match the current filters.'
              : 'No loan products configured yet.'}
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
            {products.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
          <div className="flex flex-col sm:flex-row justify-between items-center gap-3 px-4 py-3 rounded-lg border border-border bg-card">
            <span className="text-sm text-muted-foreground">
              Page {page} of {totalPages} ({totalCount} total)
            </span>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={page <= 1 || isFetching}
                onClick={() => setPage((prev) => Math.max(1, prev - 1))}
              >
                Previous
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= totalPages || isFetching}
                onClick={() => setPage((prev) => Math.min(totalPages, prev + 1))}
              >
                Next
              </Button>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
