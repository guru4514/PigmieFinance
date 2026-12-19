import { useEffect, useRef, useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import axios from "axios";
import { useTranslation } from "react-i18next";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
  CardFooter,
} from "@/shared/components/ui/card";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/shared/components/ui/table";
import { ArrowLeft, Save } from "lucide-react";
import { LoadingSpinner } from "@/shared/components/ui/loading-spinner";
import { apiClient } from "@/shared/lib/api-client";
import { extractApiErrorMessage } from "@/shared/lib/utils";
import { useAuth } from "@/shared/hooks/use-auth";
import { useCustomers } from "../../customers/hooks/use-customers";
import { useLoanProducts } from "../../loan-products/hooks/use-loan-products";
import { useCreateLoan } from "../hooks/use-loans";
import {
  indianBusinessDate,
  loanPreviewInputSchema,
  matchesPreviewInput,
  parseLoanPreview,
  type LoanPreview,
} from "../utils/loan-preview";

const loanSchema = loanPreviewInputSchema.extend({
  notes: z.string().optional(),
});
type LoanFormValues = z.infer<typeof loanSchema>;
const currency = (value: number | string) =>
  `₹${Number(value).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function NewLoanPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { user, session } = useAuth();
  const owner = JSON.stringify([
    session?.user.id,
    user?.userType === "staff" ? user.organizationId : null,
    user?.userType === "staff" ? user.id : null,
  ]);
  const createLoan = useCreateLoan(session?.user.id);
  const queryClient = useQueryClient();
  const {
    data: customersRes,
    isError: customersError,
    error: customersLoadError,
  } = useCustomers({
    limit: 100,
  });
  const {
    data: productsRes,
    isError: productsError,
    error: productsLoadError,
  } = useLoanProducts({
    isActive: true,
    limit: 100,
  });
  const customers: { id: string; fullName: string; phone: string }[] =
    customersRes?.data ?? [];
  const products: { id: string; name: string; isActive: boolean }[] =
    productsRes?.data ?? [];
  const {
    register,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm<LoanFormValues>({
    resolver: zodResolver(loanSchema),
    defaultValues: {
      customerId: "",
      loanProductId: "",
      principalAmount: 0,
      tenure: 0,
      estimatedStartDate: indianBusinessDate(),
      notes: "",
    },
  });
  const current = watch();
  const [review, setReview] = useState<{
    preview: LoanPreview;
    owner: string;
  } | null>(null);
  const [previewPending, setPreviewPending] = useState(false);
  const [message, setMessage] = useState("");
  const [page, setPage] = useState(0);
  const controller = useRef<AbortController | null>(null);
  const requestNumber = useRef(0);
  useEffect(() => () => controller.current?.abort(), []);
  const valid = loanPreviewInputSchema.safeParse(current);
  const preview =
    review &&
    review.owner === owner &&
    valid.success &&
    matchesPreviewInput(review.preview, valid.data)
      ? review.preview
      : null;

  const onPreview = async (data: LoanFormValues) => {
    const input = loanPreviewInputSchema.parse(data);
    const request = ++requestNumber.current;
    controller.current?.abort();
    controller.current = new AbortController();
    setReview(null);
    setMessage("");
    setPreviewPending(true);
    setPage(0);
    try {
      if (!session?.user.id || user?.userType !== "staff")
        throw new Error("Staff session required");
      const response = await apiClient.post("/loans/preview", input, {
        expectedAuthUserId: session.user.id,
        signal: controller.current.signal,
        timeout: 15000,
      });
      const result = parseLoanPreview(response.data, input);
      if (request === requestNumber.current)
        setReview({ preview: result, owner });
    } catch (error) {
      if (request === requestNumber.current) {
        const detail = axios.isAxiosError(error)
          ? extractApiErrorMessage(error, "")
          : "";
        setMessage(
          detail
            ? `Could not load a preview: ${detail}`
            : "Could not load a preview. Check the selected customer, active product and terms, then retry.",
        );
      }
    } finally {
      if (request === requestNumber.current) setPreviewPending(false);
    }
  };
  const onSubmit = async (data: LoanFormValues) => {
    if (!preview || previewPending || !matchesPreviewInput(preview, data)) {
      setMessage(
        "Review a current repayment preview before creating this application.",
      );
      return;
    }
    try {
      await createLoan.mutateAsync({
        ...data,
        previewFingerprint: preview.previewFingerprint,
      });
      navigate("/app/loans");
    } catch (error) {
      setReview(null);
      void queryClient.invalidateQueries({ queryKey: ["loan-products"] });
      if (
        axios.isAxiosError(error) &&
        error.response &&
        error.response.status < 500
      ) {
        const detail = extractApiErrorMessage(error, "");
        setMessage(
          detail
            ? `Submission was rejected: ${detail}`
            : "Submission was rejected. Terms may have changed; refresh and review the preview before submitting again.",
        );
      } else {
        setMessage(
          "Creation could not be confirmed. Check the loan list before submitting again.",
        );
      }
    }
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto p-6">
      <div className="flex items-center gap-4">
        <Link to="/app/loans">
          <Button variant="ghost" size="icon" aria-label="Back to loans">
            <ArrowLeft className="h-5 w-5" />
          </Button>
        </Link>
        <div>
          <h1 className="text-3xl font-bold">{t("loans.newApplication")}</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Preview the repayment terms before submitting a loan application.
          </p>
        </div>
      </div>
      <form onSubmit={handleSubmit(onSubmit)}>
        <Card>
          <CardHeader>
            <CardTitle>{t("loans.details")}</CardTitle>
            <CardDescription>
              Select a customer and an active product to review the current
              repayment terms before applying.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            {(customersError || productsError) && (
              <p role="alert" className="text-sm text-destructive">
                Customer or product options could not be loaded
                {extractApiErrorMessage(
                  customersError ? customersLoadError : productsLoadError,
                  "",
                )
                  ? `: ${extractApiErrorMessage(customersError ? customersLoadError : productsLoadError, "")}`
                  : ". Reconnect and retry before applying."}
              </p>
            )}
            <div className="space-y-2">
              <label htmlFor="loan-customer" className="text-sm font-medium">
                Customer
              </label>
              <select
                id="loan-customer"
                {...register("customerId")}
                className="flex h-10 w-full rounded-md border border-border bg-muted px-3 text-sm"
                disabled={createLoan.isPending}
              >
                <option value="">Select a customer...</option>
                {customers.map((customer) => (
                  <option key={customer.id} value={customer.id}>
                    {customer.fullName} ({customer.phone})
                  </option>
                ))}
              </select>
              {errors.customerId && (
                <p className="text-sm text-destructive">
                  {errors.customerId.message}
                </p>
              )}
            </div>
            <div className="space-y-2">
              <label htmlFor="loan-product" className="text-sm font-medium">
                Loan product
              </label>
              <select
                id="loan-product"
                {...register("loanProductId")}
                className="flex h-10 w-full rounded-md border border-border bg-muted px-3 text-sm"
                disabled={createLoan.isPending}
              >
                <option value="">Select a product...</option>
                {products
                  .filter((product) => product.isActive !== false)
                  .map((product) => (
                    <option key={product.id} value={product.id}>
                      {product.name}
                    </option>
                  ))}
              </select>
              {errors.loanProductId && (
                <p className="text-sm text-destructive">
                  {errors.loanProductId.message}
                </p>
              )}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-2">
                <label htmlFor="loan-principal" className="text-sm font-medium">
                  Principal amount (₹)
                </label>
                <Input
                  id="loan-principal"
                  type="number"
                  step="0.01"
                  min="0.01"
                  {...register("principalAmount", { valueAsNumber: true })}
                  disabled={createLoan.isPending}
                />
                {errors.principalAmount && (
                  <p className="text-sm text-destructive">
                    {errors.principalAmount.message}
                  </p>
                )}
              </div>
              <div className="space-y-2">
                <label htmlFor="loan-tenure" className="text-sm font-medium">
                  Number of installments
                </label>
                <Input
                  id="loan-tenure"
                  type="number"
                  step="1"
                  min="1"
                  max="10000"
                  {...register("tenure", { valueAsNumber: true })}
                  disabled={createLoan.isPending}
                />
                {errors.tenure && (
                  <p className="text-sm text-destructive">
                    {errors.tenure.message}
                  </p>
                )}
              </div>
            </div>
            <div className="space-y-2">
              <label
                htmlFor="loan-estimated-date"
                className="text-sm font-medium"
              >
                Estimated disbursement date
              </label>
              <Input
                id="loan-estimated-date"
                type="date"
                {...register("estimatedStartDate")}
                disabled={createLoan.isPending}
              />
              <p className="text-sm text-muted-foreground">
                Preview dates assume this start date. The actual start date is
                chosen at disbursement, when the final schedule is saved.
              </p>
              {errors.estimatedStartDate && (
                <p className="text-sm text-destructive">
                  {errors.estimatedStartDate.message}
                </p>
              )}
            </div>
            <div className="space-y-2">
              <label htmlFor="loan-notes" className="text-sm font-medium">
                Notes (optional)
              </label>
              <Input
                id="loan-notes"
                {...register("notes")}
                disabled={createLoan.isPending}
              />
            </div>
            <Button
              type="button"
              variant="outline"
              onClick={handleSubmit(onPreview)}
              disabled={
                previewPending ||
                createLoan.isPending ||
                customersError ||
                productsError
              }
            >
              {previewPending
                ? "Loading preview..."
                : "Preview repayment schedule"}
            </Button>
            {message && (
              <p role="alert" className="text-sm text-destructive">
                {message}
              </p>
            )}
            {review && !preview && !previewPending && (
              <p role="status" className="text-sm text-muted-foreground">
                The inputs or account changed. Load a fresh preview before
                submitting.
              </p>
            )}
            {preview && (
              <section
                className="space-y-4 rounded-md border border-border p-4"
                aria-label="Estimated repayment schedule"
              >
                <h2 className="font-semibold">
                  Repayment preview — estimated dates
                </h2>
                <p className="text-sm text-muted-foreground">
                  {preview.product.name}: {preview.product.interestRateAnnual}%
                  annual{" "}
                  {preview.product.interestType === "flat"
                    ? "flat"
                    : "reducing balance"}{" "}
                  interest, {preview.product.collectionFrequency} collections.
                  Fees: ₹0.00.
                </p>
                <dl className="grid grid-cols-2 md:grid-cols-3 gap-4 text-sm">
                  <div>
                    <dt>Principal</dt>
                    <dd className="font-semibold">
                      {currency(preview.totals.principal)}
                    </dd>
                  </div>
                  <div>
                    <dt>Total interest</dt>
                    <dd className="font-semibold">
                      {currency(preview.totals.interest)}
                    </dd>
                  </div>
                  <div>
                    <dt>Total repayable</dt>
                    <dd className="font-semibold">
                      {currency(preview.totals.totalPayable)}
                    </dd>
                  </div>
                  <div>
                    <dt>First installment</dt>
                    <dd>{currency(preview.totals.firstInstallment)}</dd>
                  </div>
                  <div>
                    <dt>Last installment</dt>
                    <dd>{currency(preview.totals.lastInstallment)}</dd>
                  </div>
                  <div>
                    <dt>Installments</dt>
                    <dd>{preview.schedule.length}</dd>
                  </div>
                </dl>
                <p className="text-xs text-muted-foreground">
                  Amounts are rounded to paise; review the final installment
                  adjustment. This application does not disburse money or create
                  repayment rows. Product terms are checked again before
                  submission.
                </p>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>#</TableHead>
                      <TableHead>Estimated due date</TableHead>
                      <TableHead>Principal</TableHead>
                      <TableHead>Interest</TableHead>
                      <TableHead>Due</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {preview.schedule
                      .slice(page * 20, page * 20 + 20)
                      .map((row) => (
                        <TableRow key={row.installmentNumber}>
                          <TableCell>{row.installmentNumber}</TableCell>
                          <TableCell>{row.dueDate}</TableCell>
                          <TableCell>
                            {currency(row.principalComponent)}
                          </TableCell>
                          <TableCell>
                            {currency(row.interestComponent)}
                          </TableCell>
                          <TableCell>{currency(row.dueAmount)}</TableCell>
                        </TableRow>
                      ))}
                  </TableBody>
                </Table>
                {preview.schedule.length > 20 && (
                  <div className="flex gap-3 items-center">
                    <Button
                      type="button"
                      variant="outline"
                      disabled={page === 0}
                      onClick={() => setPage(page - 1)}
                    >
                      Previous installments
                    </Button>
                    <span className="text-sm">
                      Page {page + 1} of{" "}
                      {Math.ceil(preview.schedule.length / 20)}
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={(page + 1) * 20 >= preview.schedule.length}
                      onClick={() => setPage(page + 1)}
                    >
                      Next installments
                    </Button>
                  </div>
                )}
              </section>
            )}
          </CardContent>
          <CardFooter className="flex justify-end gap-3 border-t pt-6">
            <Link to="/app/loans">
              <Button type="button" variant="ghost">
                Cancel
              </Button>
            </Link>
            <Button
              type="submit"
              disabled={!preview || previewPending || createLoan.isPending}
              className="gap-2"
            >
              {createLoan.isPending ? (
                <LoadingSpinner className="w-4 h-4" />
              ) : (
                <Save className="w-4 h-4" />
              )}
              Create Loan
            </Button>
          </CardFooter>
        </Card>
      </form>
    </div>
  );
}
