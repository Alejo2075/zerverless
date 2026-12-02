import { changePlanKey, deploymentKey } from "@zerverless/aws";
import type { ChangePlan, Deployment } from "@zerverless/domain";
import type { InMemoryTable } from "@zerverless/testing";

export const NOW = "2026-12-02T10:00:00.000Z";

export function makePlan(overrides: Partial<ChangePlan> = {}): ChangePlan {
  return {
    id: "cp_1",
    workspaceId: "ws_1",
    projectId: "proj_1",
    environmentName: "dev",
    origin: "generation",
    originId: "proj_gen_1",
    status: "deploying",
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
    validation: { cdkSynthPassed: true, typeCheckPassed: true, testsPassed: true, messages: [] },
    estimatedAwsCostImpact: "",
    estimatedUsage: "",
    deploymentSteps: [],
    verificationSteps: [],
    rollbackInformation: "",
    requestedBy: "user_1",
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

export function makeDeployment(overrides: Partial<Deployment> = {}): Deployment {
  return {
    id: "dep_1",
    workspaceId: "ws_1",
    projectId: "proj_1",
    environmentName: "dev",
    changePlanId: "cp_1",
    awsConnectionId: "conn_1",
    requestedBy: "user_1",
    approvedBy: "user_1",
    trigger: "approval",
    status: "deploying",
    runner: { codeBuildProjectName: "zerverless-deployment-deploy-dev", buildId: "build-1" },
    outputs: [],
    verificationStatus: "not-run",
    startedAt: NOW,
    ...overrides,
  };
}

export async function putPlan(table: InMemoryTable, plan: ChangePlan) {
  await table.put({ ...plan, ...changePlanKey(plan.workspaceId, plan.id) });
}

export async function putDeployment(table: InMemoryTable, deployment: Deployment) {
  await table.put({ ...deployment, ...deploymentKey(deployment.workspaceId, deployment.id) });
}
