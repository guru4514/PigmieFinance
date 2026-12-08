import { describe, expect, it } from "vitest";
import { branchesSchema, getBranchStaffCount } from "./branch-contract";
import { dueCollectionsSchema } from "../../collections/lib/due-contract";

describe("branch and collection response contracts", () => {
  it("uses the actual branch array contract including _count.staff and nullable addresses", () => {
    const parsed = branchesSchema.parse([
      {
        id: "00000000-0000-4000-8000-000000000001",
        name: "Synthetic branch",
        address: null,
        isActive: true,
        _count: { staff: 4 },
      },
      {
        id: "00000000-0000-4000-8000-000000000002",
        name: "Legacy count branch",
        address: "Main Road",
        isActive: true,
        staffCount: 2,
      },
      {
        id: "00000000-0000-4000-8000-000000000003",
        name: "Default zero branch",
        address: null,
        isActive: false,
      },
    ]);
    expect(parsed).toHaveLength(3);
    expect(getBranchStaffCount(parsed[0])).toBe(4);
    expect(getBranchStaffCount(parsed[1])).toBe(2);
    expect(getBranchStaffCount(parsed[2])).toBe(0);
    expect(branchesSchema.parse([])).toEqual([]);
  });

  it.each(["<html>", { data: [] }, null])(
    "rejects a malformed branch response rather than showing no branches",
    (value) => {
      expect(() => branchesSchema.parse(value)).toThrow();
    },
  );

  it("accepts a genuine empty due list but rejects HTML and incomplete rows", () => {
    expect(dueCollectionsSchema.parse([])).toEqual([]);
    expect(() => dueCollectionsSchema.parse("<html>")).toThrow();
    expect(() =>
      dueCollectionsSchema.parse([
        { loanId: "00000000-0000-4000-8000-000000000001" },
      ]),
    ).toThrow();
  });
});
