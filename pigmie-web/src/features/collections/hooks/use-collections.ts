import { useEffect } from "react";
import { collectionSubmissionOptions } from "../lib/collection-submission";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/shared/lib/api-client";
import { useAuth } from "@/shared/hooks/use-auth";
import { getCollectionOwner } from "@/shared/lib/offline-queue";
import { dueCollectionsSchema } from "../lib/due-contract";

export function useDueToday(date?: string) {
  return useQuery({
    queryKey: ["collections", "due-today", date],
    queryFn: () =>
      apiClient
        .get("/collections/due-today", { params: date ? { date } : undefined })
        .then((r) => dueCollectionsSchema.parse(r.data)),
  });
}

export const useCollectionsToday = useDueToday;

export function useCollections() {
  return useQuery({
    queryKey: ["collections"],
    queryFn: () => apiClient.get("/collections").then((r) => r.data),
  });
}

export function useLoan(loanId: string) {
  return useQuery({
    queryKey: ["loans", loanId],
    queryFn: () => apiClient.get(`/loans/${loanId}`).then((r) => r.data),
    enabled: !!loanId,
  });
}

export function useRecordCollection(loanId?: string) {
  const queryClient = useQueryClient();
  const { session, user } = useAuth();

  const mutation = useMutation({
    ...collectionSubmissionOptions(getCollectionOwner(session?.user.id, user)),
    onSuccess: (result) => {
      if (result.status !== "recorded") return;
      if (loanId) {
        queryClient.invalidateQueries({ queryKey: ["loans", loanId] });
      }
      queryClient.invalidateQueries({ queryKey: ["collections"] });
      queryClient.invalidateQueries({ queryKey: ["collections", "due-today"] });
      queryClient.invalidateQueries({
        queryKey: ["reports", "dashboard-summary"],
      });
    },
  });
  useEffect(() => {
    if (!mutation.isPending) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [mutation.isPending]);
  return mutation;
}

export function useSyncCollections() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (data: any) =>
      apiClient.post("/collections/sync", data).then((r) => r.data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["collections"] });
    },
  });
}
