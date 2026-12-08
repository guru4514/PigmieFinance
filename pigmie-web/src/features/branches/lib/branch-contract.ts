import { z } from "zod";

export const branchesSchema = z.array(
  z.object({
    id: z.string().uuid(),
    name: z.string(),
    address: z.string().nullable(),
    isActive: z.boolean(),
    staffCount: z.number().int().nonnegative().optional(),
    _count: z
      .object({
        staff: z.number().int().nonnegative(),
      })
      .optional(),
  }),
);

export type Branch = z.infer<typeof branchesSchema>[number];

/** Resolve staff count from Prisma `_count.staff`, `staffCount`, or `0`. */
export function getBranchStaffCount(
  branch: Pick<Branch, "_count" | "staffCount">,
): number {
  return branch._count?.staff ?? branch.staffCount ?? 0;
}
