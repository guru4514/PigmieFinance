import { useNavigate, Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Card, CardContent, CardHeader, CardTitle, CardFooter } from '@/shared/components/ui/card';
import { Button } from '@/shared/components/ui/button';
import { Input } from '@/shared/components/ui/input';
import { ArrowLeft, Save } from 'lucide-react';
import { LoadingSpinner } from '@/shared/components/ui/loading-spinner';
import { useCreateLoanProduct } from '../hooks/use-loan-products';
import {
  createLoanProductSchema,
  type CreateLoanProductFormValues,
} from '../lib/loan-product-contract';
import { useTranslation } from 'react-i18next';

export const NewLoanProductPage = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const createProduct = useCreateLoanProduct();

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<CreateLoanProductFormValues>({
    resolver: zodResolver(createLoanProductSchema),
    defaultValues: {
      name: '',
      interestType: 'flat',
      interestRateAnnual: 12,
      collectionFrequency: 'daily',
      minAmount: 1000,
      maxAmount: 50000,
      minTenure: 30,
      maxTenure: 100,
      processingFee: 0,
    },
  });

  const onSubmit = async (data: CreateLoanProductFormValues) => {
    try {
      await createProduct.mutateAsync(data);
      navigate('/app/loan-products');
    } catch {
      // Error toast is handled by useCreateLoanProduct.
    }
  };

  return (
    <div className="space-y-6 max-w-3xl mx-auto p-6">
      <div className="flex items-center gap-4">
        <Button
          variant="ghost"
          size="icon"
          className="text-muted-foreground hover:text-foreground hover:bg-muted"
          asChild
        >
          <Link to="/app/loan-products" aria-label="Back to loan products">
            <ArrowLeft className="h-5 w-5" />
          </Link>
        </Button>
        <div>
          <h1 className="text-3xl font-bold text-foreground tracking-tight">
            {t('loanProducts.createProduct')}
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Configure terms for a new loan offering.
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit(onSubmit)}>
        <Card className="bg-card border-border backdrop-blur-sm">
          <CardHeader>
            <CardTitle className="text-xl text-foreground">Product Configuration</CardTitle>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="space-y-2">
              <label htmlFor="product-name" className="text-sm font-medium text-foreground/80">
                Product Name
              </label>
              <Input
                id="product-name"
                {...register('name')}
                className="bg-muted border-border text-foreground"
                placeholder="e.g. Daily Personal Loan"
              />
              {errors.name && <p className="text-sm text-destructive">{errors.name.message}</p>}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-2">
                <label htmlFor="product-interest-type" className="text-sm font-medium text-foreground/80">
                  Interest Type
                </label>
                <select
                  id="product-interest-type"
                  {...register('interestType')}
                  className="flex h-10 w-full rounded-md border border-border bg-muted px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                >
                  <option value="flat">Flat Rate</option>
                  <option value="reducing_balance">Reducing Balance</option>
                </select>
                {errors.interestType && (
                  <p className="text-sm text-destructive">{errors.interestType.message}</p>
                )}
              </div>
              <div className="space-y-2">
                <label htmlFor="product-interest-rate" className="text-sm font-medium text-foreground/80">
                  Interest Rate (Annual %)
                </label>
                <Input
                  id="product-interest-rate"
                  type="number"
                  step="0.01"
                  min={0}
                  {...register('interestRateAnnual', { valueAsNumber: true })}
                  className="bg-muted border-border text-foreground"
                />
                {errors.interestRateAnnual && (
                  <p className="text-sm text-destructive">{errors.interestRateAnnual.message}</p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-2">
                <label htmlFor="product-frequency" className="text-sm font-medium text-foreground/80">
                  Collection Frequency
                </label>
                <select
                  id="product-frequency"
                  {...register('collectionFrequency')}
                  className="flex h-10 w-full rounded-md border border-border bg-muted px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                >
                  <option value="daily">Daily</option>
                  <option value="weekly">Weekly</option>
                  <option value="biweekly">Bi-weekly</option>
                  <option value="monthly">Monthly</option>
                </select>
                {errors.collectionFrequency && (
                  <p className="text-sm text-destructive">{errors.collectionFrequency.message}</p>
                )}
              </div>
              <div className="space-y-2">
                <label htmlFor="product-processing-fee" className="text-sm font-medium text-foreground/80">
                  Processing Fee (Flat ₹)
                </label>
                <Input
                  id="product-processing-fee"
                  type="number"
                  readOnly
                  {...register('processingFee', { valueAsNumber: true })}
                  className="bg-muted border-border text-foreground"
                />
                {errors.processingFee && (
                  <p className="text-sm text-destructive">{errors.processingFee.message}</p>
                )}
                <p className="text-xs text-muted-foreground">
                  Fees are unavailable while loan terms and fee accounting are being verified.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-2">
                <label htmlFor="product-min-amount" className="text-sm font-medium text-foreground/80">
                  Min Amount (₹)
                </label>
                <Input
                  id="product-min-amount"
                  type="number"
                  step="0.01"
                  min={0}
                  {...register('minAmount', { valueAsNumber: true })}
                  className="bg-muted border-border text-foreground"
                />
                {errors.minAmount && (
                  <p className="text-sm text-destructive">{errors.minAmount.message}</p>
                )}
              </div>
              <div className="space-y-2">
                <label htmlFor="product-max-amount" className="text-sm font-medium text-foreground/80">
                  Max Amount (₹)
                </label>
                <Input
                  id="product-max-amount"
                  type="number"
                  step="0.01"
                  min={0.01}
                  {...register('maxAmount', { valueAsNumber: true })}
                  className="bg-muted border-border text-foreground"
                />
                {errors.maxAmount && (
                  <p className="text-sm text-destructive">{errors.maxAmount.message}</p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-2">
                <label htmlFor="product-min-tenure" className="text-sm font-medium text-foreground/80">
                  Min Tenure (Installments)
                </label>
                <Input
                  id="product-min-tenure"
                  type="number"
                  step="1"
                  min={1}
                  {...register('minTenure', { valueAsNumber: true })}
                  className="bg-muted border-border text-foreground"
                />
                {errors.minTenure && (
                  <p className="text-sm text-destructive">{errors.minTenure.message}</p>
                )}
              </div>
              <div className="space-y-2">
                <label htmlFor="product-max-tenure" className="text-sm font-medium text-foreground/80">
                  Max Tenure (Installments)
                </label>
                <Input
                  id="product-max-tenure"
                  type="number"
                  step="1"
                  min={1}
                  {...register('maxTenure', { valueAsNumber: true })}
                  className="bg-muted border-border text-foreground"
                />
                {errors.maxTenure && (
                  <p className="text-sm text-destructive">{errors.maxTenure.message}</p>
                )}
              </div>
            </div>
          </CardContent>
          <CardFooter className="flex justify-end gap-3 border-t border-border/50 pt-6">
            <Button
              type="button"
              variant="ghost"
              className="text-muted-foreground hover:text-foreground hover:bg-muted"
              asChild
            >
              <Link to="/app/loan-products">Cancel</Link>
            </Button>
            <Button
              type="submit"
              disabled={createProduct.isPending}
              className="bg-primary hover:bg-primary/90 text-primary-foreground gap-2"
            >
              {createProduct.isPending ? (
                <LoadingSpinner className="w-4 h-4" />
              ) : (
                <Save className="w-4 h-4" />
              )}
              Save Product
            </Button>
          </CardFooter>
        </Card>
      </form>
    </div>
  );
};
