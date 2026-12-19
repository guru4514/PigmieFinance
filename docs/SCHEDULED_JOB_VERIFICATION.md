# Scheduled overdue processing verification

14 October 2026. Improvement-plan backlog 09. Nonzero fees remain disabled; this change classifies installments without adding debt. Live staging execution must be recorded separately from unit verification.

## Behavior and boundaries

An installment becomes overdue only after its due date in Asia/Kolkata. The job marks a loan defaulted only when an unpaid overdue installment is more than 90 calendar days old. Exactly 90 days does not qualify. This is the application's existing operational classification, not a claim about regulatory NPA treatment.

Active and defaulted loans both continue overdue classification. Fully paid rows with stale overdue status are changed to paid before default evaluation. A defaulted loan is not automatically restored to active by partial payment; full settlement and reversal follow the collection workflow. Scheduled processing preserves historical amounts and does not fabricate missing collection evidence or repair historical totals.

The job discovers candidates outside each mutation transaction, then takes the same loan-row lock used by posting, reversal and closure. It reads the current active/defaulted loan and schedules only after acquiring that lock. Concurrent workers serialize through PostgreSQL, so process-local cron serialization is supplemental. Schedule state, audit evidence and default transition commit together. Repeated runs retain one original overdue marker per installment and one default event per actual active-to-defaulted transition.

## Threat review

1. Access: only the server scheduler invokes this service; there is no public job execution endpoint.
2. Modification: a restricted runtime transaction can update only its selected organization's loan and schedules and append its audit evidence.
3. Forged requests: no browser payload reaches the scheduler. Verification's clock argument is an internal method argument, not an API option.
4. Malicious clients: payment rules remain in the collection service; candidates and status are reread under the shared loan lock.
5. Direct database access: runtime RLS remains enforced, and organization discovery uses the narrow ID-only function. Operator credentials are restricted to fixture setup and cleanup in verification.
6. Secrets: neither service nor verification emits credentials, provider errors, raw driver messages or real customer data. The ignored recovery journal records only a generated fixture organization ID and public project reference.
7. Expiry: the scheduled server operation does not borrow a browser session. Provider/session assurance still applies independently to user APIs.
8. Simultaneity: two workers, payment, reversal and closure serialize on the same loan. A payment closing a discovered candidate prevents subsequent job writes. Defaulted loans continue classifying later unpaid installments.
9. Failure: a transaction/audit failure rolls back state; later job runs retry naturally. Per-loan failures leave other loans processing; financial audit records are retained.

## Verification

Focused unit suite: 17 tests passed, including five new cases for later installments on defaulted loans, fully paid stale overdue rows, Indian midnight, the exact 90-day boundary and closure after enumeration. Existing repeated/concurrent execution and audit-failure rollback cases remain covered.

The live script is `pigmie-api/scripts/check-staging-scheduled-jobs.mjs`. Build the current backend first. It validates the fixed staging configuration, starts two independent restricted database clients, creates one synthetic organization through the operator fixture client, and limits job discovery to that organization. It verifies two-worker/payment overlap, defaulted partial payment and reversal, Indian date rollover, exact 90/91-day classification, restarted-service replay, later installments on defaulted loans, unchanged zero-fee totals and durable marker counts. Cleanup deletes only the generated organization's fixture records, verifies removal, and retains the ignored fixture journal on cleanup failure. It does not access development or mutate existing staging business records.

Live status, 14 October 2026: the restricted staging verification passed two workers/payment overlap, defaulted partial payment and reversal, Indian midnight, exact 90/91-day threshold, restarted replay, later defaulted installments and unchanged zero-fee totals. Synthetic cleanup was verified. The first live attempt exposed an existing audit defect: `ip_address` is PostgreSQL INET and rejected the value `system`, rolling back the job. System audit events now use a null IP and `Pigmie scheduled job` user-agent metadata; the rebuilt live rerun and 17 focused tests passed. This does not authorize nonzero fees or regulatory classification claims.
