/**
 * Single-table key builders per ADR 010. Partition keys embed entity type
 * (`<ROOT>#<id>#<ENTITY_TYPE>`) so each service's Lambda role can be IAM-restricted
 * to its own entity-type prefix via `dynamodb:LeadingKeys` `StringLike`.
 */

export const GSI1_NAME = "GSI1";

export interface TableKey {
  PK: string;
  SK: string;
}

// --- User (services/identity) ---

export const userKey = (userId: string): TableKey => ({ PK: `USER#${userId}`, SK: "PROFILE" });

export const userEmailGsi1Pk = (email: string): string => `EMAIL#${email.toLowerCase()}`;

// --- Workspace (services/identity) ---

export const workspaceKey = (workspaceId: string): TableKey => ({
  PK: `WORKSPACE#${workspaceId}#METADATA`,
  SK: "METADATA",
});

export const workspaceSlugGsi1Pk = (slug: string): string => `SLUG#${slug}`;

// --- Membership (services/identity) ---

export const membershipPartitionKey = (workspaceId: string): string =>
  `WORKSPACE#${workspaceId}#MEMBERSHIP`;

export const membershipKey = (workspaceId: string, userId: string): TableKey => ({
  PK: membershipPartitionKey(workspaceId),
  SK: `USER#${userId}`,
});

export const membershipReverseGsi1Pk = (userId: string): string => `USER#${userId}`;

// --- WorkspaceInvitation (services/identity) ---

export const invitationPartitionKey = (workspaceId: string): string =>
  `WORKSPACE#${workspaceId}#INVITATION`;

export const invitationKey = (workspaceId: string, invitationId: string): TableKey => ({
  PK: invitationPartitionKey(workspaceId),
  SK: `INVITATION#${invitationId}`,
});

/**
 * Sparse GSI1 index: only present on items where `status === "pending"` (the
 * item writer omits GSI1PK/GSI1SK once accepted/revoked/expired). Lets the
 * PostConfirmation Cognito trigger find every pending invitation for a
 * newly-registered email with one bounded Query, without scanning the whole
 * table (same sparse-index pattern as services/insights' MonitoringConfig).
 */
export const invitationPendingEmailGsi1Pk = (email: string): string =>
  `INVITEEMAIL#${email.toLowerCase()}`;

export const invitationPendingEmailGsi1Sk = (invitationId: string): string =>
  `INVITATION#${invitationId}`;

// --- Project (services/identity) ---

export const projectPartitionKey = (workspaceId: string): string =>
  `WORKSPACE#${workspaceId}#PROJECT`;

export const projectKey = (workspaceId: string, projectId: string): TableKey => ({
  PK: projectPartitionKey(workspaceId),
  SK: `PROJECT#${projectId}`,
});

export const projectGsi1Pk = (projectId: string): string => `PROJECT#${projectId}`;

// --- Environment (services/identity) ---

export const environmentPartitionKey = (workspaceId: string): string =>
  `WORKSPACE#${workspaceId}#ENVIRONMENT`;

export const environmentKey = (
  workspaceId: string,
  projectId: string,
  environmentName: string,
): TableKey => ({
  PK: environmentPartitionKey(workspaceId),
  SK: `PROJECT#${projectId}#ENV#${environmentName}`,
});

export const projectEnvironmentSkPrefix = (projectId: string): string =>
  `PROJECT#${projectId}#ENV#`;

// --- AWS Account Connection (services/connections) ---

export const awsConnectionPartitionKey = (workspaceId: string): string =>
  `WORKSPACE#${workspaceId}#AWSCONNECTION`;

export const awsConnectionKey = (workspaceId: string, connectionId: string): TableKey => ({
  PK: awsConnectionPartitionKey(workspaceId),
  SK: `CONNECTION#${connectionId}`,
});

/** Finds every workspace that has connected a given AWS account — used to reject duplicates. */
export const awsConnectionAccountGsi1Pk = (awsAccountId: string): string =>
  `AWSACCOUNT#${awsAccountId}`;

// --- Workload Model / Discovery / Drift Finding (services/discovery) ---

export const workloadModelKey = (
  workspaceId: string,
  projectId: string,
  environmentName: string,
): TableKey => ({
  PK: `WORKSPACE#${workspaceId}#WORKLOADMODEL`,
  SK: `PROJECT#${projectId}#ENV#${environmentName}`,
});

export const discoveryPartitionKey = (workspaceId: string): string =>
  `WORKSPACE#${workspaceId}#DISCOVERY`;

export const discoveryKey = (workspaceId: string, discoveryId: string): TableKey => ({
  PK: discoveryPartitionKey(workspaceId),
  SK: `DISCOVERY#${discoveryId}`,
});

/** Every discovery run for one project+environment, most recent last (ULID/UUID-v7-style ids sort chronologically; ids here are plain UUIDv4, so callers sort by `startedAt`). */
export const discoveryProjectEnvironmentGsi1Pk = (
  projectId: string,
  environmentName: string,
): string => `PROJECT#${projectId}#ENV#${environmentName}#DISCOVERY`;

export const driftFindingPartitionKey = (
  workspaceId: string,
  projectId: string,
  environmentName: string,
): string => `WORKSPACE#${workspaceId}#DRIFTFINDING#PROJECT#${projectId}#ENV#${environmentName}`;

export const driftFindingKey = (
  workspaceId: string,
  projectId: string,
  environmentName: string,
  findingId: string,
): TableKey => ({
  PK: driftFindingPartitionKey(workspaceId, projectId, environmentName),
  SK: `FINDING#${findingId}`,
});

// --- GenerationSession / GeneratedProject / GenerationDeployment (services/generation) ---

export const generationSessionPartitionKey = (workspaceId: string): string =>
  `WORKSPACE#${workspaceId}#GENERATIONSESSION`;

export const generationSessionKey = (workspaceId: string, sessionId: string): TableKey => ({
  PK: generationSessionPartitionKey(workspaceId),
  SK: `SESSION#${sessionId}`,
});

/** Every generation session for one project+environment — sourced for a "past generations" list. */
export const generationSessionProjectEnvironmentGsi1Pk = (
  projectId: string,
  environmentName: string,
): string => `PROJECT#${projectId}#ENV#${environmentName}#GENERATIONSESSION`;

export const generatedProjectPartitionKey = (workspaceId: string): string =>
  `WORKSPACE#${workspaceId}#GENERATEDPROJECT`;

export const generatedProjectKey = (workspaceId: string, generatedProjectId: string): TableKey => ({
  PK: generatedProjectPartitionKey(workspaceId),
  SK: `GENPROJECT#${generatedProjectId}`,
});

export const generationDeploymentPartitionKey = (workspaceId: string): string =>
  `WORKSPACE#${workspaceId}#GENERATIONDEPLOYMENT`;

export const generationDeploymentKey = (
  workspaceId: string,
  deploymentId: string,
): TableKey => ({
  PK: generationDeploymentPartitionKey(workspaceId),
  SK: `GENDEPLOY#${deploymentId}`,
});

// --- ChangePlan / Deployment (services/deployment) ---

export const changePlanPartitionKey = (workspaceId: string): string =>
  `WORKSPACE#${workspaceId}#CHANGEPLAN`;

export const changePlanKey = (workspaceId: string, changePlanId: string): TableKey => ({
  PK: changePlanPartitionKey(workspaceId),
  SK: `CHANGEPLAN#${changePlanId}`,
});

export const changePlanProjectEnvironmentGsi1Pk = (
  projectId: string,
  environmentName: string,
): string => `PROJECT#${projectId}#ENV#${environmentName}#CHANGEPLAN`;

export const deploymentPartitionKey = (workspaceId: string): string =>
  `WORKSPACE#${workspaceId}#DEPLOYMENT`;

export const deploymentKey = (workspaceId: string, deploymentId: string): TableKey => ({
  PK: deploymentPartitionKey(workspaceId),
  SK: `DEPLOYMENT#${deploymentId}`,
});

// --- Finding / Investigation / MonitoringConfig / MonitoringRun (services/insights) ---

export const findingPartitionKey = (
  workspaceId: string,
  projectId: string,
  environmentName: string,
): string => `WORKSPACE#${workspaceId}#FINDING#PROJECT#${projectId}#ENV#${environmentName}`;

export const findingKey = (
  workspaceId: string,
  projectId: string,
  environmentName: string,
  findingId: string,
): TableKey => ({
  PK: findingPartitionKey(workspaceId, projectId, environmentName),
  SK: `FINDING#${findingId}`,
});

export const investigationPartitionKey = (workspaceId: string): string =>
  `WORKSPACE#${workspaceId}#INVESTIGATION`;

export const investigationKey = (workspaceId: string, investigationId: string): TableKey => ({
  PK: investigationPartitionKey(workspaceId),
  SK: `INVESTIGATION#${investigationId}`,
});

export const monitoringConfigKey = (
  workspaceId: string,
  projectId: string,
  environmentName: string,
): TableKey => ({
  PK: `WORKSPACE#${workspaceId}#MONITORINGCONFIG`,
  SK: `PROJECT#${projectId}#ENV#${environmentName}`,
});

/**
 * Sparse GSI1 index: only present on items where `enabled: true` (the item
 * writer omits this field entirely when disabled). Lets `PollMonitoringConfigsFunction`
 * find every enabled config across every workspace with one bounded Query,
 * without scanning the whole table (ADR 032).
 */
export const MONITORING_CONFIG_ENABLED_GSI1_PK = "MONITORINGCONFIG#ENABLED";

export const monitoringConfigGsi1Sk = (
  workspaceId: string,
  projectId: string,
  environmentName: string,
): string => `WORKSPACE#${workspaceId}#PROJECT#${projectId}#ENV#${environmentName}`;

export const monitoringRunPartitionKey = (workspaceId: string): string =>
  `WORKSPACE#${workspaceId}#MONITORINGRUN`;

export const monitoringRunKey = (workspaceId: string, runId: string): TableKey => ({
  PK: monitoringRunPartitionKey(workspaceId),
  SK: `MONITORINGRUN#${runId}`,
});

// --- Per-service write restrictions (ADR 007/010) ---

/**
 * The static entity-type write restriction required by ADR 007, expressed as
 * `dynamodb:LeadingKeys` `StringLike` patterns for `services/identity`'s Lambda role.
 */
export const IDENTITY_SERVICE_WRITE_KEY_PATTERNS: readonly string[] = [
  "USER#*",
  "WORKSPACE#*#METADATA",
  "WORKSPACE#*#MEMBERSHIP",
  "WORKSPACE#*#PROJECT",
  "WORKSPACE#*#ENVIRONMENT",
  "WORKSPACE#*#INVITATION",
];

/**
 * The narrower restriction for PostConfirmationFunction (identity-stack.ts)
 * — it only ever writes a User record and, when auto-accepting pending
 * invitations, a Membership and the matching Invitation status update. It
 * never creates a Workspace/Project/Environment directly, so those patterns
 * are deliberately excluded even though the HTTP-facing service above may.
 */
export const POST_CONFIRMATION_WRITE_KEY_PATTERNS: readonly string[] = [
  "USER#*",
  "WORKSPACE#*#MEMBERSHIP",
  "WORKSPACE#*#INVITATION",
];

/** The same restriction for `services/connections` — its entity types, nothing else. */
export const CONNECTIONS_SERVICE_WRITE_KEY_PATTERNS: readonly string[] = [
  "WORKSPACE#*#AWSCONNECTION",
];

/** The same restriction for `services/discovery` — its entity types, nothing else. */
export const DISCOVERY_SERVICE_WRITE_KEY_PATTERNS: readonly string[] = [
  "WORKSPACE#*#WORKLOADMODEL",
  "WORKSPACE#*#DISCOVERY",
  "WORKSPACE#*#DRIFTFINDING#*",
];

/**
 * The same restriction for `services/generation` — its entity types, nothing
 * else. Also granted (narrowly, to the `GENERATIONDEPLOYMENT` pattern only)
 * to the CodeBuild deploy project's role, so the buildspec's status/output
 * reporting scripts can write directly without a second auth scheme (ADR 022).
 */
export const GENERATION_SERVICE_WRITE_KEY_PATTERNS: readonly string[] = [
  "WORKSPACE#*#GENERATIONSESSION",
  "WORKSPACE#*#GENERATEDPROJECT",
  "WORKSPACE#*#GENERATIONDEPLOYMENT",
];

/**
 * The same restriction for `services/deployment` — its entity types, nothing
 * else. The `DEPLOYMENT` pattern only (not `CHANGEPLAN`) is also granted,
 * narrowly, to the CodeBuild deploy project's role, mirroring the precedent
 * ADR 022 set for `GENERATION_SERVICE_WRITE_KEY_PATTERNS`.
 */
export const DEPLOYMENT_SERVICE_WRITE_KEY_PATTERNS: readonly string[] = [
  "WORKSPACE#*#CHANGEPLAN",
  "WORKSPACE#*#DEPLOYMENT",
];

/**
 * The same restriction for `services/insights` (Operate + Optimize, ADR
 * 008) — its entity types, nothing else. Deliberately does NOT include any
 * CHANGEPLAN/DEPLOYMENT pattern — services/insights never writes a Change
 * Plan or Deployment directly, only ever produces one via the
 * services/deployment handoff (ADR 034), enforcing the "every account
 * change goes through a Change Plan" principle at the IAM layer.
 */
export const INSIGHTS_SERVICE_WRITE_KEY_PATTERNS: readonly string[] = [
  "WORKSPACE#*#FINDING#*",
  "WORKSPACE#*#INVESTIGATION",
  "WORKSPACE#*#MONITORINGCONFIG",
  "WORKSPACE#*#MONITORINGRUN",
];
