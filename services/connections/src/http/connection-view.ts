import type { AwsConnectionResponse, AwsConnectionSetupResponse } from "@zerverless/contracts";
import { buildLaunchStackUrl, expectedRoleArns } from "@zerverless/domain";
import type { AwsConnection, WorkspaceRole } from "@zerverless/domain";

export interface LaunchContext {
  zerverlessAccountId: string;
  zerverlessStage: string;
  templateBaseUrl: string;
  templateFileName: string;
}

/**
 * The external ID is a shared secret with the customer's trust policy. Members
 * can see that a connection exists; only admins — the same role that can create
 * or delete one — ever see the secret that makes it work.
 */
function canSeeSecrets(role: WorkspaceRole): boolean {
  return role === "owner" || role === "admin";
}

export function toConnectionResponse(
  connection: AwsConnection,
  role: WorkspaceRole,
): AwsConnectionResponse {
  return {
    id: connection.id,
    workspaceId: connection.workspaceId,
    awsAccountId: connection.awsAccountId,
    displayName: connection.displayName,
    readRoleArn: connection.readRoleArn,
    deploymentRoleArn: connection.deploymentRoleArn,
    externalId: canSeeSecrets(role) ? connection.externalId : undefined,
    templateVersion: connection.templateVersion,
    bootstrapQualifier: connection.bootstrapQualifier,
    allowedRegions: connection.allowedRegions,
    status: connection.status,
    lastValidatedAt: connection.lastValidatedAt,
    lastValidation: connection.lastValidation,
    createdAt: connection.createdAt,
    createdBy: connection.createdBy,
  };
}

export function templateUrl(context: LaunchContext): string {
  return `${context.templateBaseUrl.replace(/\/$/, "")}/templates/${context.templateFileName}`;
}

/**
 * Setup details accompany the connection on every read, not just at creation:
 * almost every remediation in the validation report ends in "re-launch the
 * CloudFormation stack", which is only actionable if the pre-filled URL is
 * still available when the user comes back to a failed connection.
 */
export function toSetupResponse(
  connection: AwsConnection,
  role: WorkspaceRole,
  context: LaunchContext,
): AwsConnectionSetupResponse {
  const expected = expectedRoleArns({
    awsAccountId: connection.awsAccountId,
    connectionSuffix: connection.connectionSuffix,
  });

  return {
    connection: toConnectionResponse(connection, role),
    launchStackUrl: buildLaunchStackUrl({
      region: connection.allowedRegions[0] ?? "us-east-1",
      templateUrl: templateUrl(context),
      zerverlessAccountId: context.zerverlessAccountId,
      zerverlessStage: context.zerverlessStage,
      externalId: connection.externalId,
      bootstrapQualifier: connection.bootstrapQualifier,
      // Read from the connection rather than re-asked: a customer who opted in
      // once should not silently lose the permission on a re-launch.
      enableCostExplorer: connection.costExplorerEnabled,
      connectionSuffix: connection.connectionSuffix,
    }),
    templateUrl: templateUrl(context),
    expectedReadRoleArn: expected.readRoleArn,
    expectedDeploymentRoleArn: expected.deploymentRoleArn,
  };
}
