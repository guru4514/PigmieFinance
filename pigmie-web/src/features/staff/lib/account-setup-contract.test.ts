import { describe, expect, it } from "vitest";
import { setupSchema } from "./account-setup-contract";

const fixture = {
  emailConfirmed: false,
  status: "not_sent",
  kind: "invitation",
  requestedAt: null,
  retryAt: null,
  deliveryEnabled: false,
  canRequest: false,
};
describe("Account setup response", () => {
  it.each(["not_sent", "requested", "unknown", "failed"])(
    "accepts explicit %s without inventing delivery evidence",
    (status) => {
      expect(
        setupSchema.parse({
          ...fixture,
          status,
          requestedAt:
            status === "not_sent" ? null : "2026-10-14T00:00:00.000Z",
        }).status,
      ).toBe(status);
    },
  );
  it.each([
    {},
    "<html>fallback</html>",
    { ...fixture, status: "delivered" },
    { ...fixture, canRequest: "true" },
    { ...fixture, requestedAt: "bad date" },
  ])("rejects malformed status", (value) => {
    expect(setupSchema.safeParse(value).success).toBe(false);
  });
  it("drops unexpected identity secrets", () => {
    expect(
      setupSchema.parse({ ...fixture, actionLink: "synthetic-secret" }),
    ).not.toHaveProperty("actionLink");
  });
  it('keeps unresolved outcomes and disabled delivery blocked', () => {
    for (const status of ['unknown','failed']) {
      expect(setupSchema.safeParse({...fixture,status,requestedAt:'2026-10-14T00:00:00.000Z',canRequest:true}).success).toBe(false);
    }
    expect(setupSchema.safeParse({...fixture,status:'unknown',requestedAt:'2026-10-14T00:00:00.000Z',deliveryEnabled:true,canRequest:true}).success).toBe(false);
    expect(setupSchema.safeParse({...fixture,status:'failed',requestedAt:'2026-10-14T00:00:00.000Z',deliveryEnabled:true,canRequest:true}).success).toBe(true);
  });

});
