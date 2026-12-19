import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { Session } from "@supabase/supabase-js";
import { Link } from "react-router-dom";
import { Button } from "@/shared/components/ui/button";
import { hasSecondFactor } from "@/shared/lib/mfa";
import {
  prepareOfflineWorkspace,
  readOfflineWorkspace,
  WORKSPACE_CHANGED_EVENT,
} from "@/shared/lib/offline-workspace";

export function OfflineReadiness({ session }: { session: Session | null }) {
  const [online, setOnline] = useState(navigator.onLine);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const running = useRef(false);
  const status = useQuery({
    queryKey: [
      "offline-readiness",
      session?.user.id,
      session?.expires_at,
      hasSecondFactor(session?.access_token),
    ],
    networkMode: "always",
    retry: false,
    staleTime: 0,
    refetchInterval: 5_000,
    refetchOnWindowFocus: true,
    queryFn: async () => {
      const snapshot = await readOfflineWorkspace(session);
      return snapshot
        ? {
            expiresAt: snapshot.expiresAt,
            date: snapshot.date,
            loans: snapshot.loans.length,
          }
        : null;
    },
  });
  const { refetch } = status;
  useEffect(() => {
    const refresh = () => {
      setOnline(navigator.onLine);
      void refetch();
    };
    const events = ["online", "offline", "focus", WORKSPACE_CHANGED_EVENT];
    events.forEach((event) => window.addEventListener(event, refresh));
    const channel =
      typeof BroadcastChannel !== "undefined"
        ? new BroadcastChannel(WORKSPACE_CHANGED_EVENT)
        : null;
    if (channel) channel.onmessage = refresh;
    return () => {
      events.forEach((event) => window.removeEventListener(event, refresh));
      channel?.close();
    };
  }, [refetch]);
  useEffect(() => {
    if (!status.data) return;
    const timer = setTimeout(
      () => void refetch(),
      Math.max(0, status.data.expiresAt - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [status.data, refetch]);
  useEffect(() => {
    setError("");
  }, [session?.user.id]);
  const ready =
    !status.isError && !!status.data && status.data.expiresAt > Date.now();
  return (
    <section
      className="space-y-2 rounded-lg border border-border bg-card/50 p-3"
      aria-label="Offline readiness"
    >
      <p role="status" className="font-medium">
        {busy
          ? "Preparing offline work…"
          : status.isPending
            ? "Checking offline readiness…"
            : status.isError
              ? "Offline readiness unavailable"
              : ready
                ? `Ready offline until ${new Date(status.data!.expiresAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST`
                : "Preparation required for offline recording"}
      </p>
      <p className="text-sm text-muted-foreground">
        {ready
          ? `${status.data!.loans} assigned loan entries prepared for ${status.data!.date}. Each offline payment stays provisional until server confirmation.`
          : "Prepare while connected, in this browser profile, before disconnecting. New offline payments are blocked until preparation succeeds."}
      </p>
      {status.isError && (
        <p role="alert">
          Could not read device readiness. Reconnect and retry; saved payments
          are not cleared.
        </p>
      )}
      {(error || !online) && (
        <p role={error ? "alert" : "status"}>
          {error || "You are offline. Reconnect to prepare or renew access."}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button
          disabled={
            !online ||
            busy ||
            !session ||
            !hasSecondFactor(session.access_token)
          }
          onClick={async () => {
            if (running.current) return;
            running.current = true;
            setBusy(true);
            setError("");
            try {
              await prepareOfflineWorkspace();
            } catch (reason) {
              setError(
                reason instanceof Error
                  ? reason.message
                  : "Preparation failed. Reconnect and try again.",
              );
            } finally {
              running.current = false;
              setBusy(false);
              await refetch();
            }
          }}
        >
          {busy
            ? "Preparing…"
            : ready
              ? "Refresh offline preparation"
              : "Prepare offline work"}
        </Button>
        <Link className="text-primary underline" to="/offline-collections">
          Open prepared offline collections
        </Link>
      </div>
    </section>
  );
}
