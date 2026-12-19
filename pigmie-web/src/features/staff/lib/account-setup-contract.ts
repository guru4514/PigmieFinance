import { z } from "zod";

export const setupSchema = z
  .object({
    emailConfirmed: z.boolean(),
    status: z.enum(["not_sent", "requested", "unknown", "failed"]),
    kind: z.enum(["invitation", "recovery"]),
    requestedAt: z.string().datetime().nullable(),
    retryAt: z.string().datetime().nullable(),
    deliveryEnabled: z.boolean(),
    canRequest: z.boolean(),
  })
  .refine(
    (value) =>
      !value.canRequest ||
      (value.deliveryEnabled && value.status !== "unknown"),
    "Invalid request readiness",
  )
  .refine(
    (value) => value.status === "not_sent" || value.requestedAt !== null,
    "Missing attempt time",
  );
