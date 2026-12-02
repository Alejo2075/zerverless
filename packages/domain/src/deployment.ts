/**
 * The general `Deployment` entity `services/deployment` owns (Phase 7) —
 * the name `packages/domain/src/generation.ts`'s `GenerationDeployment` doc
 * comment already reserves for this. One deployment attempt of an
 * *approved* Change Plan; nothing reaches here without going through the
 * Change Plan lifecycle first (ADR 005/027).
 */

export type DeploymentStatus =
  | "starting"
  | "assuming-role"
  | "installing"
  | "synthesizing"
  | "deploying"
  | "capturing-outputs"
  | "verifying"
  | "succeeded"
  | "failed"
  | "rolled-back";

export interface DeploymentOutput {
  key: string;
  value: string;
}

export interface DeploymentRunner {
  codeBuildProjectName: string;
  buildId?: string;
}

/** Why a deployment ran: the approval of its Change Plan, or a manual redeploy of a completed plan. */
export type DeploymentTrigger = "approval" | "redeploy";

export interface Deployment {
  id: string;
  workspaceId: string;
  projectId: string;
  environmentName: string;
  changePlanId: string;
  awsConnectionId: string;
  requestedBy: string;
  approvedBy: string;
  /** Absent on deployments created before redeploys existed — treat as "approval". */
  trigger?: DeploymentTrigger;
  status: DeploymentStatus;
  runner: DeploymentRunner;
  logsUrl?: string;
  startedAt: string;
  completedAt?: string;
  outputs: DeploymentOutput[];
  verificationStatus?: "not-run" | "passed" | "failed";
  error?: { reason: string; message: string };
  recoveryInformation?: string;
}

const TERMINAL_DEPLOYMENT_STATUSES: readonly DeploymentStatus[] = ["succeeded", "failed", "rolled-back"];

export function isDeploymentTerminal(status: DeploymentStatus): boolean {
  return TERMINAL_DEPLOYMENT_STATUSES.includes(status);
}

/** Final states CodeBuild reports in its "Build State Change" event. */
export type RunnerBuildStatus = "SUCCEEDED" | "FAILED" | "FAULT" | "STOPPED" | "TIMED_OUT";

export type DeploymentFailureReason =
  | "build-failed"
  | "verification-failed"
  | "runner-fault"
  | "stopped"
  | "timed-out";

export type DeploymentOutcome =
  | { result: "succeeded" }
  | { result: "failed"; reason: DeploymentFailureReason; message: string; recovery: string };

const RECOVERY_GUIDANCE: Record<DeploymentFailureReason, string> = {
  "build-failed":
    "CloudFormation rolls a failed stack update back automatically, so the environment should be on its previous version. Open the CodeBuild logs to find the failing step, fix the cause in a new Change Plan, or redeploy the last completed Change Plan.",
  "verification-failed":
    "The deploy finished but at least one stack is not in a *_COMPLETE state. Check the stack events in the CloudFormation console of the connected account; if the stack rolled back, redeploy the last completed Change Plan.",
  "runner-fault":
    "The deployment runner failed before or after deploying. Check the CodeBuild logs, confirm the deploy role can still be assumed, and approve a new Change Plan or redeploy once the cause is fixed.",
  stopped:
    "The deployment was stopped before finishing. If CloudFormation was mid-update it rolls back on its own; check the stack status before redeploying.",
  "timed-out":
    "The deployment exceeded the runner's time limit. Check whether the CloudFormation stack is still updating; once it settles, redeploy or split the change into smaller Change Plans.",
};

export function recoveryGuidanceFor(reason: DeploymentFailureReason): string {
  return RECOVERY_GUIDANCE[reason];
}

/**
 * Decides how a deployment ended from the runner's final build status and
 * the last status the runner itself reported. A build can only "succeed"
 * if the runner also reported success — i.e. deploy and verification both
 * passed.
 */
export function resolveDeploymentOutcome(
  buildStatus: RunnerBuildStatus,
  deployment: Pick<Deployment, "status" | "verificationStatus" | "error">,
): DeploymentOutcome {
  const fail = (reason: DeploymentFailureReason, message: string): DeploymentOutcome => ({
    result: "failed",
    reason,
    message,
    recovery: recoveryGuidanceFor(reason),
  });

  if (buildStatus === "SUCCEEDED" && deployment.status === "succeeded") return { result: "succeeded" };
  if (deployment.verificationStatus === "failed") {
    return fail("verification-failed", "Post-deployment verification failed.");
  }
  switch (buildStatus) {
    case "STOPPED":
      return fail("stopped", "The deployment run was stopped.");
    case "TIMED_OUT":
      return fail("timed-out", "The deployment run timed out.");
    case "FAULT":
      return fail("runner-fault", "The deployment runner failed.");
    case "SUCCEEDED":
      return fail("runner-fault", "The runner finished without reporting a successful deployment.");
    default:
      return fail("build-failed", deployment.error?.message ?? "The deploy run failed — see the CodeBuild logs.");
  }
}
