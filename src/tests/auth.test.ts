import { describe, expect, it } from "vitest";
import auth from "../../api/routes/auth";

describe("authentication session routes", () => {
  it("returns a signed-out response for guest session probes", async () => {
    const response = await auth.request("/me");

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      user: null,
      organizationId: null,
      workspaceId: null,
      organizations: [],
      workspaces: [],
      isSuperAdmin: false,
    });
  });

  it("keeps authenticated mutations protected", async () => {
    const response = await auth.request("/switch-org", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ organizationId: "org-test" }),
    });

    expect(response.status).toBe(401);
  });
});
