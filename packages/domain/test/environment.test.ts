import { describe, expect, it } from "vitest";

import { deriveEnvironmentStatus } from "../src/environment.js";

describe("deriveEnvironmentStatus", () => {
  it("is unconfigured with no connection", () => {
    expect(deriveEnvironmentStatus({})).toBe("unconfigured");
  });

  it("stays unconfigured when only half the assignment is present", () => {
    expect(deriveEnvironmentStatus({ awsConnectionId: "conn_1" })).toBe("unconfigured");
    expect(deriveEnvironmentStatus({ region: "eu-west-1" })).toBe("unconfigured");
  });

  it("is configured once both a connection and a region are assigned", () => {
    expect(deriveEnvironmentStatus({ awsConnectionId: "conn_1", region: "eu-west-1" })).toBe(
      "configured",
    );
  });
});
