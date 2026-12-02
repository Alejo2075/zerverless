import { queryOptions } from "@tanstack/react-query";

import {
  connectionsClient,
  deploymentClient,
  discoveryClient,
  generationClient,
  identityClient,
  insightsClient,
} from "./sdk";

/** Shared by the top-bar workspace switcher, the /workspaces picker, and the
 * $workspaceId layout route's own-id resolution (there is no
 * `getWorkspace(id)` endpoint, so resolving one id means reading this same
 * cached list). */
export function workspacesQueryOptions() {
  return queryOptions({
    queryKey: ["workspaces"],
    queryFn: () => identityClient.listWorkspaces(),
  });
}

export function projectsQueryOptions(workspaceId: string) {
  return queryOptions({
    queryKey: ["projects", workspaceId],
    queryFn: () => identityClient.listProjects(workspaceId),
  });
}

/** Shared by the project layout route (breadcrumb/sidebar labels + environment
 * list) and its index page. */
export function projectQueryOptions(workspaceId: string, projectId: string) {
  return queryOptions({
    queryKey: ["project", workspaceId, projectId],
    queryFn: () => identityClient.getProject(workspaceId, projectId),
  });
}

/** Shared between the connections list route and the project home's
 * environment assignment, so both read the same cache entry under the same key. */
export function connectionsQueryOptions(workspaceId: string) {
  return queryOptions({
    queryKey: ["aws-connections", workspaceId],
    queryFn: () => connectionsClient.listAwsConnections(workspaceId),
  });
}

export function membersQueryOptions(workspaceId: string) {
  return queryOptions({
    queryKey: ["members", workspaceId],
    queryFn: () => identityClient.listMembers(workspaceId),
  });
}

export function invitationsQueryOptions(workspaceId: string) {
  return queryOptions({
    queryKey: ["invitations", workspaceId],
    queryFn: () => identityClient.listInvitations(workspaceId),
  });
}

/** Returns 404 (via ApiError) until a discovery has completed at least once — the architecture route treats that as "no model yet" rather than an error. */
export function workloadModelQueryOptions(
  workspaceId: string,
  projectId: string,
  environmentName: string,
) {
  return queryOptions({
    queryKey: ["workload-model", workspaceId, projectId, environmentName],
    queryFn: () => discoveryClient.getWorkloadModel(workspaceId, projectId, environmentName),
    retry: false,
  });
}

export function driftFindingsQueryOptions(
  workspaceId: string,
  projectId: string,
  environmentName: string,
) {
  return queryOptions({
    queryKey: ["drift-findings", workspaceId, projectId, environmentName],
    queryFn: () => discoveryClient.listDriftFindings(workspaceId, projectId, environmentName),
  });
}

/** Polled while a discovery is in progress (see the architecture route's `refetchInterval`). */
export function discoveryQueryOptions(workspaceId: string, discoveryId: string) {
  return queryOptions({
    queryKey: ["discovery", workspaceId, discoveryId],
    queryFn: () => discoveryClient.getDiscovery(workspaceId, discoveryId),
  });
}

/** The chat session driving Phase 6 (Create) — polled while a message send or generation run is in flight. */
export function generationSessionQueryOptions(workspaceId: string, sessionId: string) {
  return queryOptions({
    queryKey: ["generation-session", workspaceId, sessionId],
    queryFn: () => generationClient.getGenerationSession(workspaceId, sessionId),
  });
}

/** Polled while `GeneratedProject.status` is still "generating" (see the create route's `refetchInterval`). */
export function generatedProjectQueryOptions(workspaceId: string, generatedProjectId: string) {
  return queryOptions({
    queryKey: ["generated-project", workspaceId, generatedProjectId],
    queryFn: () => generationClient.getGeneratedProject(workspaceId, generatedProjectId),
  });
}

/** Polled while a Change Plan is validating/deploying (Phase 7 — Deploy, ADR 027). */
export function changePlanQueryOptions(workspaceId: string, changePlanId: string) {
  return queryOptions({
    queryKey: ["change-plan", workspaceId, changePlanId],
    queryFn: () => deploymentClient.getChangePlan(workspaceId, changePlanId),
  });
}

export function changePlansQueryOptions(
  workspaceId: string,
  filters?: { projectId?: string; environmentName?: string },
) {
  return queryOptions({
    queryKey: ["change-plans", workspaceId, filters?.projectId, filters?.environmentName],
    queryFn: () => deploymentClient.listChangePlans(workspaceId, filters),
  });
}

/** Polled while a CodeBuild deploy run is in progress. */
export function deploymentQueryOptions(workspaceId: string, deploymentId: string) {
  return queryOptions({
    queryKey: ["deployment", workspaceId, deploymentId],
    queryFn: () => deploymentClient.getDeployment(workspaceId, deploymentId),
  });
}

/** Deployment history, newest first — for one Change Plan or one project environment. */
export function deploymentsQueryOptions(
  workspaceId: string,
  filters: { projectId?: string; environmentName?: string; changePlanId?: string },
) {
  return queryOptions({
    queryKey: ["deployments", workspaceId, filters.projectId, filters.environmentName, filters.changePlanId],
    queryFn: () => deploymentClient.listDeployments(workspaceId, filters),
  });
}

// --- services/insights (Phase 8/9 — Operate + Optimize, ADR 029) ---

export function findingsQueryOptions(
  workspaceId: string,
  filters: { projectId: string; environmentName: string; source?: "operate" | "optimize" },
) {
  return queryOptions({
    queryKey: ["findings", workspaceId, filters.projectId, filters.environmentName, filters.source],
    queryFn: () => insightsClient.listFindings(workspaceId, filters),
  });
}

export function findingQueryOptions(
  workspaceId: string,
  findingId: string,
  filters: { projectId: string; environmentName: string },
) {
  return queryOptions({
    queryKey: ["finding", workspaceId, findingId],
    queryFn: () => insightsClient.getFinding(workspaceId, findingId, filters),
  });
}

/** Polled while an investigation is still collecting/analyzing. */
export function investigationQueryOptions(workspaceId: string, investigationId: string) {
  return queryOptions({
    queryKey: ["investigation", workspaceId, investigationId],
    queryFn: () => insightsClient.getInvestigation(workspaceId, investigationId),
  });
}

export function checksQueryOptions(workspaceId: string) {
  return queryOptions({
    queryKey: ["checks", workspaceId],
    queryFn: () => insightsClient.listChecks(workspaceId),
  });
}

export function monitoringConfigQueryOptions(
  workspaceId: string,
  filters: { projectId: string; environmentName: string },
) {
  return queryOptions({
    queryKey: ["monitoring-config", workspaceId, filters.projectId, filters.environmentName],
    queryFn: () => insightsClient.getMonitoringConfig(workspaceId, filters),
  });
}
