import {
  submitCollection,
  type CollectionInput,
  type CollectionOwner,
} from "../../../shared/lib/offline-queue";

import { recordOfflineCollection } from "../../../shared/lib/offline-workspace";

/** Persist offline operations now; never hold a payment in a volatile paused mutation. */
export function collectionSubmissionOptions(
  owner: CollectionOwner | undefined,
) {
  return {
    networkMode: "always" as const,
    mutationFn: async (data: CollectionInput) => {
      if (!owner)
        throw new Error(
          "Sign in with a staff account before recording a collection.",
        );
      if (!navigator.onLine) {
        return recordOfflineCollection(data, owner);
      }
      return submitCollection(data, owner);
    },
  };
}
