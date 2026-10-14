import { z } from "zod";
export const dueCollectionsSchema = z.array(
  z.object({
    loanId: z.string().uuid(),
    customer: z.object({
      fullName: z.string(),
      phone: z.string().nullable().optional(),
      address: z.string().nullable().optional(),
    }),
    todayExpected: z.number().finite().nonnegative(),
    overdueAmount: z.number().finite().nonnegative(),
    totalRemaining: z.number().finite().nonnegative(),
    collectedToday: z.number().finite().nonnegative(),
    visitedToday: z.boolean(),
  }),
);
