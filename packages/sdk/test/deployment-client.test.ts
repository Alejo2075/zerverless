import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createDeploymentClient } from "../src/deployment-client.js";

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

const changePlan = {
  id: "cp_1",
  workspaceId: "ws_1",
  projectId: "proj_1",
  environmentName: "dev",
  origin: "generation",
  originId: "proj_gen_1",
  status: "validating",
  title: "Deploy",
  summary: "",
  s3Bucket: "artifacts-bucket",
  s3Prefix: "cp_1/",
  applicationCodeChanges: [],
  cdkChanges: [],
  configurationChanges: [],
  iamChanges: [],
  affectedResources: [],
  infrastructureDiff: [],
  estimatedAwsCostImpact: "",
  estimatedUsage: "",
  deploymentSteps: [],
  verificationSteps: [],
  rollbackInformation: "",
  requestedBy: "user_1",
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};

describe("createDeploymentClient", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    fetchMock.mockReset();
    vi.unstubAllGlobals();
  });

  it("starts a Change Plan from a generated project", async () => {
    fetchMock.mockResolvedValue(jsonResponse(202, { changePlan }));

    const client = createDeploymentClient({ baseUrl: "https://api.test" });
    const result = await client.startChangePlanFromGeneratedProject("ws_1", "proj_gen_1");

    expect(result.status).toBe("validating");
    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.test/workspaces/ws_1/generated-projects/proj_gen_1/change-plan",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("approves a Change Plan with no request body", async () => {
    const deployment = {
      id: "dep_1",
      workspaceId: "ws_1",
      projectId: "proj_1",
      environmentName: "dev",
      changePlanId: "cp_1",
      awsConnectionId: "conn_1",
      requestedBy: "user_1",
      approvedBy: "user_1",
      status: "starting",
      runner: { codeBuildProjectName: "zerverless-deployment-deploy-dev" },
      outputs: [],
      startedAt: new Date().toISOString(),
    };
    fetchMock.mockResolvedValue(
      jsonResponse(200, { changePlan: { ...changePlan, status: "deploying" }, deployment }),
    );

    const client = createDeploymentClient({ baseUrl: "https://api.test" });
    const result = await client.approveChangePlan("ws_1", "cp_1");

    expect(result.changePlan.status).toBe("deploying");
    expect(result.deployment.status).toBe("starting");
    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.test/workspaces/ws_1/change-plans/cp_1/approve",
      expect.objectContaining({ method: "POST", body: undefined }),
    );
  });

  it("rejects a Change Plan with a reason", async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { changePlan: { ...changePlan, status: "rejected" } }));

    const client = createDeploymentClient({ baseUrl: "https://api.test" });
    const result = await client.rejectChangePlan("ws_1", "cp_1", "Too risky");

    expect(result.status).toBe("rejected");
    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.test/workspaces/ws_1/change-plans/cp_1/reject",
      expect.objectContaining({ method: "POST", body: JSON.stringify({ reason: "Too risky" }) }),
    );
  });

  it("lists Change Plans filtered by project and environment", async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { changePlans: [changePlan] }));

    const client = createDeploymentClient({ baseUrl: "https://api.test" });
    const result = await client.listChangePlans("ws_1", { projectId: "proj_1", environmentName: "dev" });

    expect(result).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.test/workspaces/ws_1/change-plans?projectId=proj_1&environmentName=dev",
      expect.objectContaining({ method: "GET" }),
    );
  });

  const deployment = {
    id: "dep_2",
    workspaceId: "ws_1",
    projectId: "proj_1",
    environmentName: "dev",
    changePlanId: "cp_1",
    awsConnectionId: "conn_1",
    requestedBy: "user_1",
    approvedBy: "user_1",
    trigger: "redeploy",
    status: "starting",
    runner: { codeBuildProjectName: "zerverless-deployment-deploy-dev" },
    outputs: [],
    startedAt: new Date().toISOString(),
  };

  it("redeploys a completed Change Plan", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(202, { changePlan: { ...changePlan, status: "completed" }, deployment }),
    );

    const client = createDeploymentClient({ baseUrl: "https://api.test" });
    const result = await client.redeployChangePlan("ws_1", "cp_1");

    expect(result.deployment.trigger).toBe("redeploy");
    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.test/workspaces/ws_1/change-plans/cp_1/redeploy",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("lists deployments filtered by Change Plan", async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { deployments: [deployment] }));

    const client = createDeploymentClient({ baseUrl: "https://api.test" });
    const result = await client.listDeployments("ws_1", { changePlanId: "cp_1" });

    expect(result).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.test/workspaces/ws_1/deployments?changePlanId=cp_1",
      expect.objectContaining({ method: "GET" }),
    );
  });
});
