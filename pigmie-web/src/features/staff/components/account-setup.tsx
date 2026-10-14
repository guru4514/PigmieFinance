import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { setupSchema } from "../lib/account-setup-contract";
import { apiClient } from "@/shared/lib/api-client";
import { Button } from "@/shared/components/ui/button";

export function AccountSetup({ id }: { id: string }) {
  const client = useQueryClient();
  const key = ["staff-account-setup", id];
  const status = useQuery({
    queryKey: key,
    queryFn: async () =>
      setupSchema.parse(
        (await apiClient.get(`/staff/${id}/account-setup`)).data,
      ),
    staleTime: 0,
    refetchInterval: 30_000,
  });
  const request = useMutation({
    mutationFn: async () =>
      setupSchema.parse(
        (await apiClient.post(`/staff/${id}/account-setup`)).data,
      ),
    onSuccess: (data) => client.setQueryData(key, data),
    onSettled: () => client.invalidateQueries({ queryKey: key }),
  });
  const data = status.data;
  return (
    <div className="space-y-4">
      <p>
        Account emails use the existing staff account. The recipient must
        complete password setup and the normal MFA checks before accessing their
        assigned work.
      </p>
      {status.isPending && <p>Checking account status…</p>}
      {status.isError && (
        <p role="alert">
          Account status is unavailable. Reconnect and refresh before requesting
          an email.
        </p>
      )}
      {data && (
        <>
          <p>
            Email confirmation: {data.emailConfirmed ? "Confirmed" : "Pending"}.
            This does not confirm password setup or MFA readiness.
          </p>
          <p role="status">
            {data.status === "unknown"
              ? "Delivery outcome unknown. Ask the operator to review the existing attempt before retrying."
              : data.status === "failed"
                ? "The previous email was rejected before delivery. The operator has reviewed it; its history is preserved."
              : data.status === "requested"
                ? "Email requested. Inbox delivery and link acceptance are not confirmed."
                : "No account email has been requested through this workflow."}
          </p>
          {data.requestedAt && (
            <p>
              Last attempt: {new Date(data.requestedAt).toLocaleString("en-IN")}
            </p>
          )}
          {!data.deliveryEnabled && (
            <p>
              Email delivery is disabled in this environment. The account is
              retained; do not create it again. The operator must verify the
              email provider and application redirect before enabling delivery.
            </p>
          )}
          {data.retryAt && (data.status === "requested" || data.status === "failed") && (
            <p>
              Another email can be requested after{" "}
              {new Date(data.retryAt).toLocaleString("en-IN")} if the link has
              expired or the email did not arrive.
            </p>
          )}
        </>
      )}
      {request.isError && (
        <p role="alert">
          The request could not be confirmed. Refresh its status before trying
          again.
        </p>
      )}
      <div className="flex gap-2">
        <Button
          variant="outline"
          disabled={status.isFetching || request.isPending}
          onClick={() => {
            request.reset();
            void status.refetch();
          }}
        >
          Refresh status
        </Button>
        <Button
          disabled={
            !data?.canRequest ||
            status.isError ||
            status.isFetching ||
            request.isPending
          }
          onClick={() => request.mutate()}
        >
          {request.isPending
            ? "Requesting…"
            : data?.kind === "recovery"
              ? "Request password recovery email"
              : "Request invitation email"}
        </Button>
      </div>
    </div>
  );
}
