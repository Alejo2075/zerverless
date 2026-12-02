/**
 * Builds the CloudFormation "quick create" console URL the customer opens in
 * their own account to create the two Zerverless roles (ADR 014). Pure string
 * construction: every value comes from the caller, nothing is read from the
 * environment, so this is fully unit-testable and safe to reuse in the UI.
 */

export interface LaunchStackParams {
  /** Region the customer's CloudFormation stack is created in. IAM is global; this only decides which console region loads. */
  region: string;
  /** Public HTTPS URL of the published, versioned template (see infrastructure/customer-templates). */
  templateUrl: string;
  /** Zerverless's own platform account, trusted by the created roles. */
  zerverlessAccountId: string;
  /** Zerverless stage, which selects the `zerverless-connect-<stage>-*` principal prefix in the trust policy. */
  zerverlessStage: string;
  externalId: string;
  /** CDK bootstrap qualifier the deployment role is allowed to assume roles for (ADR 015). */
  bootstrapQualifier: string;
  enableCostExplorer: boolean;
  /** Suffixes both role names, so a second connection from the same account doesn't collide. */
  connectionSuffix: string;
}

export const LAUNCH_STACK_NAME_PREFIX = "zerverless-connect-";

/**
 * CloudFormation's quick-create form ignores unknown `param_*` entries but
 * silently drops a required parameter that isn't supplied, leaving the user
 * staring at a blank field they have no way to fill correctly — so every
 * template parameter must appear here.
 */
export function buildLaunchStackUrl(params: LaunchStackParams): string {
  const query = new URLSearchParams({
    templateURL: params.templateUrl,
    stackName: `${LAUNCH_STACK_NAME_PREFIX}${params.connectionSuffix}`,
    param_ZerverlessAccountId: params.zerverlessAccountId,
    param_ZerverlessStage: params.zerverlessStage,
    param_ExternalId: params.externalId,
    param_ConnectionSuffix: params.connectionSuffix,
    param_BootstrapQualifier: params.bootstrapQualifier,
    param_EnableCostExplorer: params.enableCostExplorer ? "true" : "false",
  });

  return `https://${params.region}.console.aws.amazon.com/cloudformation/home?region=${encodeURIComponent(
    params.region,
  )}#/stacks/quickcreate?${query.toString()}`;
}

/**
 * The role ARNs the launched stack will produce, shown next to the launch
 * button so the user can recognize the values they're about to paste back
 * (and spot immediately if they landed in the wrong account).
 */
export function expectedRoleArns(input: { awsAccountId: string; connectionSuffix: string }): {
  readRoleArn: string;
  deploymentRoleArn: string;
} {
  return {
    readRoleArn: `arn:aws:iam::${input.awsAccountId}:role/ZerverlessReadRole-${input.connectionSuffix}`,
    deploymentRoleArn: `arn:aws:iam::${input.awsAccountId}:role/ZerverlessDeploymentRole-${input.connectionSuffix}`,
  };
}
