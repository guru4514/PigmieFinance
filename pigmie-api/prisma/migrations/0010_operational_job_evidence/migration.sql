BEGIN;

CREATE ROLE pigmie_monitor NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
GRANT USAGE ON SCHEMA public TO pigmie_monitor;

CREATE TABLE public.operation_job_runs (
  id uuid PRIMARY KEY,
  job_name text NOT NULL CHECK (job_name IN ('overdue_installments','provisioning_reconciliation','verification')),
  status text NOT NULL CHECK (status IN ('running','succeeded','failed')),
  started_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  finished_at timestamptz,
  processed_count integer NOT NULL DEFAULT 0 CHECK (processed_count BETWEEN 0 AND 10000000),
  failed_count integer NOT NULL DEFAULT 0 CHECK (failed_count BETWEEN 0 AND 10000000),
  CHECK ((status = 'running' AND finished_at IS NULL) OR (status <> 'running' AND finished_at IS NOT NULL)),
  CHECK (status <> 'succeeded' OR failed_count = 0)
);
CREATE INDEX idx_operation_job_name_started ON public.operation_job_runs(job_name, started_at DESC);
ALTER TABLE public.operation_job_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.operation_job_runs FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.operation_job_runs FROM PUBLIC, anon, authenticated, pigmie_runtime, pigmie_monitor, pigmie_app;

CREATE FUNCTION public.runtime_job_started(run_id uuid, job text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  INSERT INTO public.operation_job_runs(id,job_name,status) VALUES(run_id,job,'running');
END;
$$;
CREATE FUNCTION public.runtime_job_finished(run_id uuid, job text, outcome text, processed integer, failures integer)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  IF outcome NOT IN ('succeeded','failed') OR processed IS NULL OR failures IS NULL THEN
    RAISE EXCEPTION 'Invalid operational completion' USING ERRCODE='22023';
  END IF;
  UPDATE public.operation_job_runs SET status=outcome, finished_at=clock_timestamp(),
    processed_count=processed, failed_count=failures
    WHERE id=run_id AND job_name=job AND status='running';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Operational run is missing or already completed' USING ERRCODE='22023';
  END IF;
END;
$$;
CREATE FUNCTION public.runtime_job_health()
RETURNS TABLE(job_name text, last_started timestamptz, last_succeeded timestamptz, last_failed timestamptz, running_since timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog AS $$
 SELECT jobs.job,
   max(r.started_at),
   max(r.finished_at) FILTER(WHERE r.status='succeeded'),
   max(r.finished_at) FILTER(WHERE r.status='failed'),
   min(r.started_at) FILTER(WHERE r.status='running')
 FROM (VALUES ('overdue_installments'::text), ('provisioning_reconciliation'::text)) jobs(job)
 LEFT JOIN public.operation_job_runs r ON r.job_name=jobs.job
 GROUP BY jobs.job ORDER BY jobs.job;
$$;
REVOKE ALL ON FUNCTION public.runtime_job_started(uuid,text), public.runtime_job_finished(uuid,text,text,integer,integer), public.runtime_job_health() FROM PUBLIC, anon, authenticated, pigmie_app, pigmie_monitor, pigmie_runtime;
GRANT EXECUTE ON FUNCTION public.runtime_job_started(uuid,text), public.runtime_job_finished(uuid,text,text,integer,integer), public.runtime_job_health() TO pigmie_runtime;
GRANT EXECUTE ON FUNCTION public.runtime_job_health() TO pigmie_monitor;

COMMIT;
