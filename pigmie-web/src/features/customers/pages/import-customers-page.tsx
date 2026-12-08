import { useCallback, useEffect, useRef, useState } from "react";
import axios from "axios";
import { Link } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/shared/components/ui/button";
import { useAuth } from "@/shared/hooks/use-auth";
import { apiClient } from "@/shared/lib/api-client";
import {
  checkImportPreview,
  checkImportReceipt,
  contactFields,
  defaultContactMapping,
  mapContactRows,
  parseContactCsv,
} from "../lib/contact-import";
import type {
  ColumnMapping,
  ContactCsv,
  ImportPreview,
  ImportReceipt,
  ImportRow,
} from "../lib/contact-import";

type Source = {
  name: string;
  owner: string;
  csv: ContactCsv;
  organizationId: string;
  actorId: string;
  authId: string;
};
const labels = {
  fullName: "Full name",
  phone: "Phone",
  email: "Email",
  address: "Address",
  branchId: "Branch ID",
  assignedAgentId: "Agent ID",
};
const statuses = {
  new: "New contact",
  existing: "Already matches — skip",
  duplicate: "Repeated row — skip",
  invalid: "Invalid",
  conflict: "Conflict — review",
};
function failureMessage(error: unknown) {
  if (axios.isAxiosError<unknown>(error)) {
    const body = error.response?.data;
    if (
      body &&
      typeof body === "object" &&
      "error" in body &&
      body.error &&
      typeof body.error === "object" &&
      "message" in body.error &&
      typeof body.error.message === "string" &&
      body.error.message.length <= 500
    )
      return body.error.message;
  }
  return "The request could not be confirmed. Keep the same file and mapping, reconnect and check or retry the same import.";
}

export const ImportCustomersPage = () => {
  const { user, session, isMfaVerified } = useAuth();
  const queryClient = useQueryClient();
  const staff = user?.userType === "staff" ? user : undefined;
  const owner =
    staff && session
      ? `${session.user.id}:${staff.organizationId}:${staff.id}`
      : "";
  const ownerRef = useRef(owner);
  ownerRef.current = owner;
  const sequence = useRef(0);
  const pending = useRef<AbortController | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [source, setSource] = useState<Source | null>(null);
  const [mapping, setMapping] = useState<ColumnMapping>([]);
  const [ignoredReviewed, setIgnoredReviewed] = useState(false);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [receipt, setReceipt] = useState<ImportReceipt | null>(null);
  const [busy, setBusy] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [error, setError] = useState("");
  const activeSource = source?.owner === owner ? source : null;
  const cancelPending = useCallback(() => {
    sequence.current++;
    pending.current?.abort();
  }, []);

  useEffect(() => {
    cancelPending();
    setSource(null);
    setMapping([]);
    setPreview(null);
    setReceipt(null);
    setIgnoredReviewed(false);
    setUncertain(false);
    setBusy(false);
    setError("");
    if (fileInput.current) fileInput.current.value = "";
    return cancelPending;
  }, [owner, cancelPending]);

  const permitted =
    !!staff &&
    ["org_admin", "branch_manager"].includes(staff.role) &&
    !!session &&
    isMfaVerified;
  const locked = busy || uncertain;
  const reset = () => {
    if (locked) return;
    sequence.current++;
    setSource(null);
    setPreview(null);
    setReceipt(null);
    setMapping([]);
    setError("");
    setIgnoredReviewed(false);
    if (fileInput.current) fileInput.current.value = "";
  };
  const loadFile = async (file: File | undefined) => {
    if (!file || locked || !staff || !session || !permitted) return;
    const capturedOwner = owner;
    const generation = ++sequence.current;
    setBusy(true);
    setError("");
    setPreview(null);
    setReceipt(null);
    setSource(null);
    try {
      if (!/\.csv$/i.test(file.name) || file.size > 1024 * 1024)
        throw new Error("Choose a CSV file smaller than 1 MB.");
      const csv = parseContactCsv(await file.text());
      if (sequence.current !== generation || ownerRef.current !== capturedOwner)
        return;
      setSource({
        name: file.name,
        owner: capturedOwner,
        csv,
        organizationId: staff.organizationId,
        actorId: staff.id,
        authId: session.user.id,
      });
      setMapping(defaultContactMapping(csv.headers));
      setIgnoredReviewed(false);
    } catch (error) {
      if (sequence.current === generation)
        setError(
          error instanceof Error
            ? error.message
            : "Could not read this CSV. Nothing was sent.",
        );
    } finally {
      if (sequence.current === generation) setBusy(false);
    }
  };
  const changeMapping = (column: number, field: ColumnMapping[number]) => {
    if (locked) return;
    setMapping((current) =>
      current.map((value, index) => (index === column ? field : value)),
    );
    setPreview(null);
    setReceipt(null);
    setIgnoredReviewed(false);
    setError("");
  };
  const send = async (mode: "preview" | "commit") => {
    if (
      !source ||
      busy ||
      !permitted ||
      source.owner !== ownerRef.current ||
      (mode === "preview" && uncertain)
    )
      return;
    if (mode === "commit" && (!preview?.canCommit || !preview.fingerprint))
      return;
    const generation = ++sequence.current;
    const capturedOwner = source.owner;
    const abort = new AbortController();
    pending.current = abort;
    let rows: ImportRow[];
    try {
      rows = mapContactRows(source.csv, mapping, ignoredReviewed);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Review the mapping.");
      return;
    }
    const payload = {
      kind: "contacts",
      expectedOrganizationId: source.organizationId,
      expectedActorId: source.actorId,
      rows,
      ...(mode === "commit" ? { fingerprint: preview!.fingerprint } : {}),
    };
    setBusy(true);
    setError("");
    if (mode === "preview") setPreview(null);
    try {
      const result = await apiClient.post<unknown>(
        `/customers/import/${mode}`,
        payload,
        {
          expectedAuthUserId: source.authId,
          signal: abort.signal,
          timeout: 30000,
        },
      );
      if (sequence.current !== generation || ownerRef.current !== capturedOwner)
        return;
      if (mode === "preview") {
        const plan = checkImportPreview(result.data, rows);
        setPreview(plan);
        if (plan.receipt) {
          setReceipt(plan.receipt);
          setUncertain(false);
        }
      } else {
        const completed = checkImportReceipt(result.data, rows);
        if (completed.batchId !== preview!.batchId)
          throw new Error("Import result identity changed");
        setReceipt(completed);
        setUncertain(false);
        void queryClient.invalidateQueries({ queryKey: ["customers"] });
      }
    } catch (error) {
      if (sequence.current !== generation || ownerRef.current !== capturedOwner)
        return;
      const status = axios.isAxiosError(error)
        ? error.response?.status
        : undefined;
      const rejected =
        status !== undefined && [400, 401, 403, 409, 413, 429].includes(status);
      setError(
        mode === "preview" && !rejected
          ? "Could not verify an import preview. Reconnect and request a fresh preview."
          : failureMessage(error),
      );
      if (mode === "commit" && !rejected) setUncertain(true);
      else if (mode === "commit") {
        setPreview(null);
        setUncertain(false);
      }
    } finally {
      if (sequence.current === generation) setBusy(false);
    }
  };

  return (
    <div className="space-y-6 p-6 max-w-6xl mx-auto">
      <div className="flex items-start gap-3">
        <Button variant="ghost" size="icon" className="mt-1 shrink-0 text-muted-foreground hover:text-foreground" asChild>
          <Link to="/app/customers" aria-label="Back to customers">
            <ArrowLeft className="w-5 h-5" />
          </Link>
        </Button>
        <div>
          <h1 className="text-3xl font-bold text-foreground">Import Contacts</h1>
          <p className="text-muted-foreground mt-2">
            Map your CSV, review every record, then import the whole validated
            batch.
          </p>
        </div>
      </div>
      <div className="rounded-lg border border-border p-4 bg-card">
        <strong>Contacts only</strong>
        <p>
          Opening balances, loans, payments and schedules require approved
          source data and reconciliation rules. Financial imports are not
          enabled.
        </p>
        <p className="mt-2 text-sm text-muted-foreground">
          Up to 200 records per batch. Phone values stay as reviewed strings;
          country codes are not guessed. Existing contacts are never overwritten
          by this import.
        </p>
      </div>
      {!permitted && (
        <p role="alert">
          Sign in with administrator or branch-manager access and complete
          verification before importing.
        </p>
      )}
      <div className="rounded-lg border border-border bg-card p-5 space-y-4">
        <label htmlFor="contact-import-file" className="block font-medium">
          Choose a contact CSV
        </label>
        <input
          key={owner}
          ref={fileInput}
          id="contact-import-file"
          type="file"
          accept=".csv,text/csv"
          disabled={!permitted || locked}
          className="block w-full max-w-md text-sm text-muted-foreground file:mr-4 file:py-2 file:px-4 file:rounded-md file:border file:border-border file:text-sm file:font-medium file:bg-muted file:text-foreground hover:file:bg-muted/80 cursor-pointer disabled:opacity-50"
          onChange={(event) => {
            void loadFile(event.target.files?.[0]);
          }}
        />
        <p className="text-sm text-muted-foreground">
          Blank records are ignored; all nonblank records are reviewed. Name and
          phone are required. Optional branch and agent columns use existing
          IDs; managers use their current branch. Unassigned administrator
          imports stay unassigned.
        </p>
        {busy && (
          <p role="status">
            {source ? "Checking the server…" : "Reading the file…"}
          </p>
        )}
        {activeSource && !receipt && (
          <>
            <p>
              {activeSource.name} · {activeSource.csv.records.length} records
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              {activeSource.csv.headers.map((header, index) => (
                <label key={index} className="space-y-1">
                  <span className="block text-sm">Column: {header}</span>
                  <select
                    aria-label={`Map ${header}`}
                    value={mapping[index] ?? ""}
                    disabled={locked}
                    onChange={(event) =>
                      changeMapping(
                        index,
                        event.target.value as ColumnMapping[number],
                      )
                    }
                    className="w-full rounded border border-border bg-background p-2"
                  >
                    <option value="">Ignore this column</option>
                    {contactFields.map((field) => (
                      <option key={field} value={field}>
                        {labels[field]}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
            {mapping.includes("") && (
              <label className="flex gap-2">
                <input
                  type="checkbox"
                  checked={ignoredReviewed}
                  disabled={locked}
                  onChange={(event) => {
                    if (!locked) {
                      setIgnoredReviewed(event.target.checked);
                      setPreview(null);
                    }
                  }}
                />
                I reviewed the columns that will be ignored.
              </label>
            )}
            <div className="flex flex-wrap gap-3">
              <Button
                onClick={() => {
                  void send("preview");
                }}
                disabled={!permitted || locked}
              >
                Preview import
              </Button>
              <Button variant="outline" onClick={reset} disabled={locked}>
                Choose another file
              </Button>
            </div>
          </>
        )}
      </div>
      {error && (
        <p
          role="alert"
          className="rounded border border-destructive p-4 text-destructive"
        >
          {error}
        </p>
      )}
      {uncertain && activeSource && (
        <div role="status" className="rounded border border-amber-500 p-4">
          <p>
            The previous request is unconfirmed. Keep this file and mapping. An
            identical retry recovers a committed result or safely attempts the
            same import.
          </p>
          <Button
            className="mt-3"
            onClick={() => {
              void send("commit");
            }}
            disabled={busy || !permitted}
          >
            Check or retry this import
          </Button>
        </div>
      )}
      {preview && activeSource && !receipt && (
        <section className="space-y-4" aria-label="Contact import preview">
          <h2 className="text-xl font-semibold">Review contact import</h2>
          <p>
            {preview.newCount} new contacts · {preview.skippedCount} rows to
            skip. Exact matches and repeated identical records are shown below.
          </p>
          {!preview.canCommit && (
            <p role="alert">
              Nothing can be imported until every invalid or conflicting record
              is corrected. Edit the source CSV or mapping, then preview again.
            </p>
          )}
          <div className="max-h-[480px] overflow-auto border border-border rounded-lg">
            <table className="w-full min-w-[850px] text-sm">
              <thead className="bg-muted sticky top-0">
                <tr>
                  {[
                    "Record",
                    "Name / phone",
                    "Email / address",
                    "Branch / agent",
                    "Decision",
                    "Errors",
                  ].map((title) => (
                    <th className="p-3 text-left" key={title}>
                      {title}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {preview.rows.map((row) => (
                  <tr className="border-t border-border" key={row.row}>
                    <td className="p-3">{row.row}</td>
                    <td className="p-3 break-words">
                      {row.contact?.fullName ??
                        source?.csv.records[row.row - 2]?.[
                          mapping.indexOf("fullName")
                        ]}
                      <br />
                      {row.contact?.phone ??
                        source?.csv.records[row.row - 2]?.[
                          mapping.indexOf("phone")
                        ]}
                    </td>
                    <td className="p-3 break-words">
                      {row.contact?.email ?? "—"}
                      <br />
                      {row.contact?.address ?? "—"}
                    </td>
                    <td className="p-3 break-all">
                      {row.contact?.branchId ?? "Unassigned"}
                      <br />
                      {row.contact?.assignedAgentId ?? "Unassigned"}
                    </td>
                    <td className="p-3">
                      {statuses[row.status]}
                      {row.duplicateOf ? ` (record ${row.duplicateOf})` : ""}
                    </td>
                    <td className="p-3">{row.errors.join(" ") || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Button
            onClick={() => {
              void send("commit");
            }}
            disabled={!preview.canCommit || locked || !permitted}
          >
            Import reviewed contacts
          </Button>
        </section>
      )}
      {receipt && activeSource && (
        <section
          role="status"
          className="rounded-lg border border-emerald-500 p-5 space-y-3"
        >
          <h2 className="text-xl font-semibold">Import recorded</h2>
          <p>
            {receipt.replayed
              ? "Recovered the earlier committed result. Contacts were not created again."
              : "The contact batch and its receipt were saved together."}
          </p>
          <p>
            {receipt.successCount} contacts created · {receipt.skippedCount}{" "}
            records skipped in this import.
          </p>
          <p className="text-sm break-all">
            Import reference: {receipt.batchId}
          </p>
          <p className="text-sm">
            Recorded:{" "}
            {new Intl.DateTimeFormat("en-IN", {
              timeZone: "Asia/Kolkata",
              dateStyle: "medium",
              timeStyle: "short",
            }).format(new Date(receipt.committedAt))}{" "}
            IST
          </p>
          <div className="flex gap-3">
            <Button variant="outline" onClick={reset}>
              Choose another file
            </Button>
            <Link to="/app/customers" className="text-primary underline">
              View customers
            </Link>
          </div>
        </section>
      )}
    </div>
  );
};
