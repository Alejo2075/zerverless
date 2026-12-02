import { describe, expect, it } from "vitest";

import {
  awsConnectionAccountGsi1Pk,
  awsConnectionKey,
  CONNECTIONS_SERVICE_WRITE_KEY_PATTERNS,
  environmentKey,
  IDENTITY_SERVICE_WRITE_KEY_PATTERNS,
  membershipKey,
  membershipPartitionKey,
  projectEnvironmentSkPrefix,
  projectGsi1Pk,
  projectKey,
  userEmailGsi1Pk,
  userKey,
  workspaceKey,
  workspaceSlugGsi1Pk,
} from "../src/keys.js";

describe("key builders", () => {
  it("builds the User key and email GSI partition key", () => {
    expect(userKey("user_1")).toEqual({ PK: "USER#user_1", SK: "PROFILE" });
    expect(userEmailGsi1Pk("Person@Example.com")).toBe("EMAIL#person@example.com");
  });

  it("builds the Workspace key and slug GSI partition key", () => {
    expect(workspaceKey("ws_1")).toEqual({
      PK: "WORKSPACE#ws_1#METADATA",
      SK: "METADATA",
    });
    expect(workspaceSlugGsi1Pk("acme-corp")).toBe("SLUG#acme-corp");
  });

  it("builds the Membership key under the workspace's membership partition", () => {
    expect(membershipKey("ws_1", "user_1")).toEqual({
      PK: "WORKSPACE#ws_1#MEMBERSHIP",
      SK: "USER#user_1",
    });
    expect(membershipPartitionKey("ws_1")).toBe("WORKSPACE#ws_1#MEMBERSHIP");
  });

  it("builds the Project key and its GSI partition key", () => {
    expect(projectKey("ws_1", "proj_1")).toEqual({
      PK: "WORKSPACE#ws_1#PROJECT",
      SK: "PROJECT#proj_1",
    });
    expect(projectGsi1Pk("proj_1")).toBe("PROJECT#proj_1");
  });

  it("builds the Environment key and the per-project SK prefix", () => {
    expect(environmentKey("ws_1", "proj_1", "dev")).toEqual({
      PK: "WORKSPACE#ws_1#ENVIRONMENT",
      SK: "PROJECT#proj_1#ENV#dev",
    });
    expect(projectEnvironmentSkPrefix("proj_1")).toBe("PROJECT#proj_1#ENV#");
  });
});

describe("connections service key builders", () => {
  it("builds the AwsConnection key and account GSI partition key", () => {
    expect(awsConnectionKey("ws_1", "conn_1")).toEqual({
      PK: "WORKSPACE#ws_1#AWSCONNECTION",
      SK: "CONNECTION#conn_1",
    });
    expect(awsConnectionAccountGsi1Pk("123456789012")).toBe("AWSACCOUNT#123456789012");
  });
});

describe("per-service write key patterns", () => {
  it("keeps identity and connections patterns disjoint", () => {
    const overlap = IDENTITY_SERVICE_WRITE_KEY_PATTERNS.filter((pattern) =>
      CONNECTIONS_SERVICE_WRITE_KEY_PATTERNS.includes(pattern),
    );
    expect(overlap).toEqual([]);
  });

  it("covers exactly the entity types services/connections owns", () => {
    expect([...CONNECTIONS_SERVICE_WRITE_KEY_PATTERNS]).toEqual(["WORKSPACE#*#AWSCONNECTION"]);
  });
});
