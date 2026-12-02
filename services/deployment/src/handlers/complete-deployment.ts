import { createDocumentClient, Table } from "@zerverless/aws";
import { loadDeploymentServiceEnv } from "@zerverless/config";
import { resolveDeploymentOutcome } from "@zerverless/domain";
import type { RunnerBuildStatus } from "@zerverless/domain";
import { createTelemetry } from "@zerverless/observability";

import { ChangePlanRepository } from "../repositories/change-plan-repository.js";
import { DeploymentRepository } from "../repositories/deployment-repository.js";

/** The parts of EventBridge's "CodeBuild Build State Change" event this handler reads. */
export interface CodeBuildStateChangeEvent {
  detail: {
    "build-status": string;
    "build-id"?: string;
    "additional-information"?: {
      environment?: { "environment-variables"?: Array<{ name: string; value: string }> };
      logs?: { "deep-link"?: string };
    };
  };
}

const FINAL_STATUSES: readonly RunnerBuildStatus[] = [
  "SUCCEEDED",
  "FAILED",
  "FAULT",
  "STOPPED",
  "TIMED_OUT",
];

interface Deps {
  changePlans: ChangePlanRepository;
  deployments: DeploymentRepository;
  logger: { info(message: string): void; warn(message: string): void };
  now?: () => string;
}

/**
 * Closes a deployment when its CodeBuild run ends (Phase 7). The runner
 * reports progress and verification itself; this handler only interprets
 * the final result: the Deployment becomes succeeded/failed with recovery
 * guidance, and the Change Plan that triggered it moves deploying →
 * verifying → completed, or to failed. Redeploys of a completed plan only
 * update their own Deployment record.
 */
export function createCompleteDeploymentHandler(deps: Deps) {
  return async (event: CodeBuildStateChangeEvent): Promise<void> => {
    const buildStatus = event.detail["build-status"] as RunnerBuildStatus;
    if (!FINAL_STATUSES.includes(buildStatus)) return;

    const variables = Object.fromEntries(
      (event.detail["additional-information"]?.environment?.["environment-variables"] ?? []).map(
        (v) => [v.name, v.value],
      ),
    );
    const workspaceId = variables.ZERVERLESS_WORKSPACE_ID;
    const deploymentId = variables.ZERVERLESS_DEPLOYMENT_ID;
    if (!workspaceId || !deploymentId) {
      deps.logger.warn(
        `Build ${event.detail["build-id"] ?? "?"} has no Zerverless deployment variables — ignored.`,
      );
      return;
    }

    const deployment = await deps.deployments.get(workspaceId, deploymentId);
    if (!deployment) {
      deps.logger.warn(
        `Deployment ${deploymentId} not found for build ${event.detail["build-id"] ?? "?"}.`,
      );
      return;
    }

    const now = (deps.now ?? (() => new Date().toISOString()))();
    const outcome = resolveDeploymentOutcome(buildStatus, deployment);
    const logsUrl =
      event.detail["additional-information"]?.logs?.["deep-link"] ?? deployment.logsUrl;

    const finalDeployment =
      outcome.result === "succeeded"
        ? {
            ...deployment,
            status: "succeeded" as const,
            completedAt: deployment.completedAt ?? now,
            logsUrl,
          }
        : {
            ...deployment,
            status: "failed" as const,
            completedAt: deployment.completedAt ?? now,
            logsUrl,
            error: { reason: outcome.reason, message: outcome.message },
            recoveryInformation: outcome.recovery,
          };
    await deps.deployments.save(finalDeployment);

    const plan = await deps.changePlans.get(workspaceId, deployment.changePlanId);
    if (!plan || plan.status !== "deploying" || plan.deploymentId !== deployment.id) {
      deps.logger.info(
        `Deployment ${deployment.id} finished (${outcome.result}); no Change Plan transition needed.`,
      );
      return;
    }

    if (outcome.result === "succeeded") {
      // The runner already verified every stack; record both steps of the lifecycle.
      await deps.changePlans.save({ ...plan, status: "verifying", updatedAt: now });
      await deps.changePlans.save({
        ...plan,
        status: "completed",
        completedAt: now,
        updatedAt: now,
      });
    } else {
      await deps.changePlans.save({
        ...plan,
        status: "failed",
        error: { reason: outcome.reason, message: outcome.message, recovery: outcome.recovery },
        updatedAt: now,
      });
    }
  };
}

const env = loadDeploymentServiceEnv();
const { logger } = createTelemetry("deployment-complete-deployment");
const table = new Table(createDocumentClient(), env.TABLE_NAME, env.GSI1_NAME);

export const handler = createCompleteDeploymentHandler({
  changePlans: new ChangePlanRepository(table),
  deployments: new DeploymentRepository(table),
  logger,
});
