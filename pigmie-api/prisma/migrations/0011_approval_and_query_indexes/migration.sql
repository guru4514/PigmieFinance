-- Additive timezone alignment for approval_requests and tenant/FK query indexes.
BEGIN;

ALTER TABLE public.approval_requests
  ALTER COLUMN "createdAt" TYPE TIMESTAMPTZ USING "createdAt" AT TIME ZONE 'UTC',
  ALTER COLUMN "updatedAt" TYPE TIMESTAMPTZ USING "updatedAt" AT TIME ZONE 'UTC',
  ALTER COLUMN "reviewedAt" TYPE TIMESTAMPTZ USING "reviewedAt" AT TIME ZONE 'UTC';

CREATE INDEX "idx_customers_org_branch" ON public.customers("organization_id", "branch_id");
CREATE INDEX "idx_loans_product" ON public.loans("loan_product_id");
CREATE INDEX "idx_collections_org_status_reversed_at" ON public.collections("organization_id", "status", "reversed_at");
CREATE INDEX "idx_deposits_org_status_date" ON public.cash_deposits("organization_id", "status", "deposit_date");
CREATE INDEX "idx_deposits_agent_status_date" ON public.cash_deposits("agent_id", "status", "deposit_date");
CREATE INDEX "idx_documents_org_entity" ON public.documents("organization_id", "related_entity_type", "related_entity_id");
CREATE UNIQUE INDEX "documents_organization_id_file_path_key" ON public.documents("organization_id", "file_path");
CREATE INDEX "idx_audit_org_created" ON public.audit_logs("organization_id", "created_at");
CREATE INDEX "idx_approval_requests_org_status_created" ON public.approval_requests("organizationId", "status", "createdAt");
CREATE INDEX "idx_approval_requests_org_entity" ON public.approval_requests("organizationId", "entityType", "entityId");
CREATE INDEX "idx_approval_requests_submitted_by" ON public.approval_requests("submittedById");
CREATE INDEX "idx_approval_requests_reviewed_by" ON public.approval_requests("reviewedById");
CREATE UNIQUE INDEX "approval_requests_pending_unique_idx" ON public.approval_requests("organizationId", "actionType", "entityType", "entityId") WHERE ("status" = 'pending');

COMMIT;
