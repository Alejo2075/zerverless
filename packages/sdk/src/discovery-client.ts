import {
  getDiscoveryResponseSchema,
  listDriftFindingsResponseSchema,
  startDiscoveryResponseSchema,
  workloadModelResponseSchema,
} from "@zerverless/contracts";
import type {
  DiscoveryResponse,
  ListDriftFindingsResponse,
  StartDiscoveryRequest,
  StartDiscoveryResponse,
  WorkloadModelResponse,
} from "@zerverless/contracts";

import type { SdkClientOptions } from "./http.js";
import { request } from "./http.js";

export type DiscoveryClientOptions = SdkClientOptions;

export interface DiscoveryClient {
  startDiscovery(
    workspaceId: string,
    input: StartDiscoveryRequest,
  ): Promise<StartDiscoveryResponse>;
  getDiscovery(workspaceId: string, discoveryId: string): Promise<DiscoveryResponse>;
  getWorkloadModel(
    workspaceId: string,
    projectId: string,
    environmentName: string,
  ): Promise<WorkloadModelResponse>;
  listDriftFindings(
    workspaceId: string,
    projectId: string,
    environmentName: string,
  ): Promise<ListDriftFindingsResponse>;
}

/**
 * Typed client for every endpoint `services/discovery` exposes (Phase 5 —
 * Discover). Same runtime-validated-response discipline as
 * `createConnectionsClient`.
 */
export function createDiscoveryClient(options: DiscoveryClientOptions): DiscoveryClient {
  return {
    startDiscovery: (workspaceId, input) =>
      request(
        options,
        startDiscoveryResponseSchema,
        "POST",
        `/workspaces/${workspaceId}/discoveries`,
        input,
      ),
    getDiscovery: (workspaceId, discoveryId) =>
      request(
        options,
        getDiscoveryResponseSchema,
        "GET",
        `/workspaces/${workspaceId}/discoveries/${discoveryId}`,
      ).then((result) => result.discovery),
    getWorkloadModel: (workspaceId, projectId, environmentName) =>
      request(
        options,
        workloadModelResponseSchema,
        "GET",
        `/workspaces/${workspaceId}/projects/${projectId}/environments/${environmentName}/workload-model`,
      ),
    listDriftFindings: (workspaceId, projectId, environmentName) =>
      request(
        options,
        listDriftFindingsResponseSchema,
        "GET",
        `/workspaces/${workspaceId}/projects/${projectId}/environments/${environmentName}/drift-findings`,
      ),
  };
}
