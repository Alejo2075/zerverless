import { describe, expect, it } from "vitest";

import { associateResources } from "../src/associate.js";
import type { WorkloadResource } from "../src/resource.js";

const resource = (overrides: Partial<WorkloadResource> = {}): WorkloadResource => ({
  id: "res_1",
  arn: "arn:aws:lambda:eu-west-1:123456789012:function:foo",
  service: "lambda",
  type: "function",
  name: "foo",
  region: "eu-west-1",
  accountId: "123456789012",
  tags: {},
  configuration: {},
  associationStatus: "unassociated",
  ...overrides,
});

describe("associateResources", () => {
  it("associates a resource whose account+region matches a tracked environment", () => {
    const results = associateResources([resource()], [
      { projectId: "proj_1", environmentName: "dev", awsAccountId: "123456789012", region: "eu-west-1" },
    ]);

    expect(results).toHaveLength(1);
    const result = results[0]!;
    expect(result.associationStatus).toBe("associated");
    expect(result.projectId).toBe("proj_1");
    expect(result.environmentName).toBe("dev");
  });

  it("leaves a resource unassociated when no environment matches its account+region", () => {
    const results = associateResources([resource({ region: "us-east-1" })], [
      { projectId: "proj_1", environmentName: "dev", awsAccountId: "123456789012", region: "eu-west-1" },
    ]);

    expect(results).toHaveLength(1);
    const result = results[0]!;
    expect(result.associationStatus).toBe("unassociated");
    expect(result.projectId).toBeUndefined();
  });
});
