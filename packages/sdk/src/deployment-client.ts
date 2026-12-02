import {
  approveChangePlanResponseSchema,
  createChangePlanResponseSchema,
  getChangePlanResponseSchema,
  getDeploymentResponseSchema,
  listChangePlansResponseSchema,
  listDeploymentsResponseSchema,
  redeployChangePlanResponseSchema,
  rejectChangePlanResponseSchema,
} from "@zerverless/contracts";
import type { ChangePlanResponse, DeploymentResponse } from "@zerverless/contracts";

import type { SdkClientOptions } from "./http.js";
import { request } from "./http.js";

export type DeploymentClientOptions = SdkClientOptions;

export interface DeploymentClient {
  startChangePlanFromGeneratedProject(
    workspaceId: string,
    generatedProjectId: string,
  ): Promise<ChangePlanResponse>;
  listChangePlans(
    workspaceId: string,
    filters?: { projectId?: string; environmentName?: string },
  ): Promise<ChangePlanResponse[]>;
  getChangePlan(workspaceId: string, changePlanId: string): Promise<ChangePlanResponse>;
  approveChangePlan(
    workspaceId: string,
    changePlanId: string,
  ): Promise<{ changePlan: ChangePlanResponse; deployment: DeploymentResponse }>;
  rejectChangePlan(workspaceId: string, changePlanId: string, reason: string): Promise<ChangePlanResponse>;
  redeployChangePlan(
    workspaceId: string,
    changePlanId: string,
  ): Promise<{ changePlan: ChangePlanResponse; deployment: DeploymentResponse }>;
  getDeployment(workspaceId: string, deploymentId: string): Promise<DeploymentResponse>;
  listDeployments(
    workspaceId: string,
    filters?: { projectId?: string; environmentName?: string; changePlanId?: string },
  ): Promise<DeploymentResponse[]>;
}

/**
 * Typed client for every endpoint `services/deployment` exposes (Phase 7 —
 * Deploy, ADR 027). The only client capable of ever starting a real deploy
 * against a customer's AWS account — Create, Operate, and Optimize's
 * clients never get a deploy method of their own (the plan's Unifying
 * Principle).
 */
export function createDeploymentClient(options: DeploymentClientOptions): DeploymentClient {
  return {
    startChangePlanFromGeneratedProject: (workspaceId, generatedProjectId) =>
      request(
        options,
        createChangePlanResponseSchema,
        "POST",
        `/workspaces/${workspaceId}/generated-projects/${generatedProjectId}/change-plan`,
      ).then((result) => result.changePlan),
    listChangePlans: (workspaceId, filters) => {
      const params = new URLSearchParams();
      if (filters?.projectId) params.set("projectId", filters.projectId);
      if (filters?.environmentName) params.set("environmentName", filters.environmentName);
      const query = params.toString();
      return request(
        options,
        listChangePlansResponseSchema,
        "GET",
        `/workspaces/${workspaceId}/change-plans${query ? `?${query}` : ""}`,
      ).then((result) => result.changePlans);
    },
    getChangePlan: (workspaceId, changePlanId) =>
      request(
        options,
        getChangePlanResponseSchema,
        "GET",
        `/workspaces/${workspaceId}/change-plans/${changePlanId}`,
      ).then((result) => result.changePlan),
    // No request body — the approver is always the authenticated caller
    // (approve-change-plan.ts derives it from the JWT, never from client input).
    approveChangePlan: (workspaceId, changePlanId) =>
      request(
        options,
        approveChangePlanResponseSchema,
        "POST",
        `/workspaces/${workspaceId}/change-plans/${changePlanId}/approve`,
      ),
    rejectChangePlan: (workspaceId, changePlanId, reason) =>
      request(
        options,
        rejectChangePlanResponseSchema,
        "POST",
        `/workspaces/${workspaceId}/change-plans/${changePlanId}/reject`,
        { reason },
      ).then((result) => result.changePlan),
    redeployChangePlan: (workspaceId, changePlanId) =>
      request(
        options,
        redeployChangePlanResponseSchema,
        "POST",
        `/workspaces/${workspaceId}/change-plans/${changePlanId}/redeploy`,
      ),
    listDeployments: (workspaceId, filters) => {
      const params = new URLSearchParams();
      if (filters?.projectId) params.set("projectId", filters.projectId);
      if (filters?.environmentName) params.set("environmentName", filters.environmentName);
      if (filters?.changePlanId) params.set("changePlanId", filters.changePlanId);
      const query = params.toString();
      return request(
        options,
        listDeploymentsResponseSchema,
        "GET",
        `/workspaces/${workspaceId}/deployments${query ? `?${query}` : ""}`,
      ).then((result) => result.deployments);
    },
    getDeployment: (workspaceId, deploymentId) =>
      request(
        options,
        getDeploymentResponseSchema,
        "GET",
        `/workspaces/${workspaceId}/deployments/${deploymentId}`,
      ).then((result) => result.deployment),
  };
}
