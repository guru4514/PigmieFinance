import { z } from "zod";
export const branchesSchema = z.array(
  z.object({
    id: z.string().uuid(),
    name: z.string(),
    address: z.string().nullable(),
    isActive: z.boolean(),
    staffCount: z.number().int().nonnegative().optional(),
  }),
);
export type Branch = z.infer<typeof branchesSchema>[number];
