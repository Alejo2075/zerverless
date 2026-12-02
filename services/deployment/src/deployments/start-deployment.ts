import { randomUUID } from "node:crypto";

import type { CodeBuildClient } from "@aws-sdk/client-codebuild";
import { deploymentKey, startBuild } from "@zerverless/aws";
import { hasAtLeastRole, isDeployable, isDeploymentTerminal } from "@zerverless/domain";
import type {
  AwsConnection,
  ChangePlan,
  Deployment,
  DeploymentTrigger,
  Environment,
  WorkspaceRole,
} from "@zerverless/domain";
import { BadRequestError, ConflictError } from "@zerverless/http";

import type { CallerContext } from "../http/context.js";
import type { AwsConnectionReader } from "../repositories/aws-connection-reader.js";
import type { DeploymentRepository } from "../repositories/deployment-repository.js";
import type { EnvironmentReader } from "../repositories/environment-reader.js";

export interface StartDeploymentDeps {
  environments: EnvironmentReader;
  connections: AwsConnectionReader;
  deployments: DeploymentRepository;
  codeBuild: CodeBuildClient;
  codeBuildProjectName: string;
  tableName: string;
}

/** Production requires "admin"; other environments "member" (ADR 028). */
export function requiredApprovalRole(plan: Pick<ChangePlan, "environmentName">): WorkspaceRole {
  return plan.environmentName === "prod" ? "admin" : "member";
}

export function assertCanDeploy(caller: CallerContext, plan: ChangePlan, action: string): void {
  const requiredRole = requiredApprovalRole(plan);
  if (!hasAtLeastRole(caller.role, requiredRole)) {
    throw new ConflictError(
      "INSUFFICIENT_APPROVAL_ROLE",
      `${action} a Change Plan for "${plan.environmentName}" requires the "${requiredRole}" role.`,
    );
  }
}

export interface DeployTarget {
  environment: Environment & { region: string };
  connection: AwsConnection;
}

/**
 * Resolves where a plan deploys and checks it is deployable right now — run
 * before changing any state, so a missing or revoked deploy role stops the
 * request without leaving the plan half-approved.
 */
export async function resolveDeployTarget(
  deps: Pick<StartDeploymentDeps, "environments" | "connections">,
  workspaceId: string,
  plan: ChangePlan,
): Promise<DeployTarget> {
  const environment = await deps.environments.get(
    workspaceId,
    plan.projectId,
    plan.environmentName,
  );
  if (!environment?.awsConnectionId || !environment.region) {
    throw new BadRequestError(
      "ENVIRONMENT_NOT_CONFIGURED",
      "This environment has no AWS account connected yet.",
    );
  }
  const connection = await deps.connections.get(workspaceId, environment.awsConnectionId);
  if (!connection || !isDeployable(connection)) {
    throw new ConflictError(
      "CONNECTION_NOT_DEPLOYABLE",
      "The connected AWS account doesn't have deploy access configured yet.",
    );
  }
  return { environment: { ...environment, region: environment.region }, connection };
}

/** One deployment at a time per project environment — two concurrent CDK deploys would race. */
export async function assertNoDeploymentInProgress(
  deps: Pick<StartDeploymentDeps, "deployments">,
  workspaceId: string,
  plan: Pick<ChangePlan, "projectId" | "environmentName">,
): Promise<void> {
  const running = (await deps.deployments.listForWorkspace(workspaceId)).find(
    (deployment) =>
      deployment.projectId === plan.projectId &&
      deployment.environmentName === plan.environmentName &&
      !isDeploymentTerminal(deployment.status),
  );
  if (running) {
    throw new ConflictError(
      "DEPLOYMENT_IN_PROGRESS",
      `Deployment "${running.id}" is still running in this environment. Wait for it to finish first.`,
    );
  }
}

/**
 * Starts one CodeBuild deploy run of a Change Plan's artifacts into the
 * environment's connected account (ADR 005/006/027). The run reports
 * progress to DynamoDB itself; complete-deployment.ts closes it when
 * CodeBuild finishes.
 */
export async function startDeployment(
  deps: StartDeploymentDeps,
  input: {
    caller: CallerContext;
    plan: ChangePlan;
    target: DeployTarget;
    trigger: DeploymentTrigger;
    now: string;
  },
): Promise<Deployment> {
  const { caller, plan, target, trigger, now } = input;
  const { environment, connection } = target;

  const deployment: Deployment = {
    id: `dep_${randomUUID()}`,
    workspaceId: caller.workspaceId,
    projectId: plan.projectId,
    environmentName: plan.environmentName,
    changePlanId: plan.id,
    awsConnectionId: connection.id,
    requestedBy: plan.requestedBy,
    approvedBy: caller.userId,
    trigger,
    status: "starting",
    runner: { codeBuildProjectName: deps.codeBuildProjectName },
    outputs: [],
    verificationStatus: "not-run",
    startedAt: now,
  };
  await deps.deployments.create(deployment);

  const key = deploymentKey(caller.workspaceId, deployment.id);
  const build = await startBuild(deps.codeBuild, {
    projectName: deps.codeBuildProjectName,
    environmentVariables: {
      ARTIFACTS_BUCKET: plan.s3Bucket,
      CHANGE_PLAN_S3_PREFIX: plan.s3Prefix,
      DEPLOY_ROLE_ARN: connection.deploymentRoleArn ?? "",
      EXTERNAL_ID: connection.externalId,
      REGION: environment.region,
      TABLE_NAME: deps.tableName,
      DEPLOYMENT_PK: key.PK,
      DEPLOYMENT_SK: key.SK,
      // Read back by complete-deployment.ts from the CodeBuild state-change event.
      ZERVERLESS_WORKSPACE_ID: caller.workspaceId,
      ZERVERLESS_DEPLOYMENT_ID: deployment.id,
    },
  });
  const started = { ...deployment, runner: { ...deployment.runner, buildId: build.buildId } };
  await deps.deployments.save(started);
  return started;
}
