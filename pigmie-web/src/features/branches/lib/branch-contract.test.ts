import { describe, expect, it } from "vitest";
import { branchesSchema } from "./branch-contract";
import { dueCollectionsSchema } from "../../collections/lib/due-contract";
describe("branch and collection response contracts", () => {
  it("uses the actual branch array contract including empty and nullable addresses", () => {
    expect(
      branchesSchema.parse([
        {
          id: "00000000-0000-4000-8000-000000000001",
          name: "Synthetic branch",
          address: null,
          isActive: true,
        },
      ]),
    ).toHaveLength(1);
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
