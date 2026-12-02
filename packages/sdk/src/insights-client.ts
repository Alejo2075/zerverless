import {
  getFindingResponseSchema,
  getInvestigationResponseSchema,
  getMonitoringConfigResponseSchema,
  listChecksResponseSchema,
  listFindingsResponseSchema,
  putMonitoringConfigResponseSchema,
  runOptimizationScanResponseSchema,
  startInvestigationResponseSchema,
  updateFindingStatusResponseSchema,
  generateCorrectionResponseSchema,
} from "@zerverless/contracts";
import type {
  CheckDefinitionResponse,
  FindingResponse,
  InvestigationResponse,
  MonitoringConfigResponse,
  PutMonitoringConfigRequest,
} from "@zerverless/contracts";

import type { SdkClientOptions } from "./http.js";
import { request } from "./http.js";

export type InsightsClientOptions = SdkClientOptions;

export interface InsightsClient {
  startInvestigation(
    workspaceId: string,
    input: { projectId: string; environmentName: string; question: string },
  ): Promise<InvestigationResponse>;
  getInvestigation(workspaceId: string, investigationId: string): Promise<InvestigationResponse>;
  listFindings(
    workspaceId: string,
    filters: { projectId: string; environmentName: string; source?: "operate" | "optimize" },
  ): Promise<FindingResponse[]>;
  getFinding(
    workspaceId: string,
    findingId: string,
    filters: { projectId: string; environmentName: string },
  ): Promise<FindingResponse>;
  updateFindingStatus(
    workspaceId: string,
    findingId: string,
    input: { status: "resolved" | "dismissed"; projectId: string; environmentName: string },
  ): Promise<FindingResponse>;
  listChecks(workspaceId: string): Promise<CheckDefinitionResponse[]>;
  runOptimizationScan(
    workspaceId: string,
    input: { projectId: string; environmentName: string },
  ): Promise<FindingResponse[]>;
  generateCorrection(
    workspaceId: string,
    findingId: string,
    filters: { projectId: string; environmentName: string },
  ): Promise<FindingResponse>;
  getMonitoringConfig(
    workspaceId: string,
    filters: { projectId: string; environmentName: string },
  ): Promise<MonitoringConfigResponse | null>;
  putMonitoringConfig(
    workspaceId: string,
    input: { projectId: string; environmentName: string } & PutMonitoringConfigRequest,
  ): Promise<MonitoringConfigResponse>;
}

/** Typed client for every endpoint `services/insights` exposes (Phase 8/9 — Operate + Optimize, ADR 029). */
export function createInsightsClient(options: InsightsClientOptions): InsightsClient {
  return {
    startInvestigation: (workspaceId, input) =>
      request(
        options,
        startInvestigationResponseSchema,
        "POST",
        `/workspaces/${workspaceId}/investigations`,
        input,
      ).then((result) => result.investigation),
    getInvestigation: (workspaceId, investigationId) =>
      request(
        options,
        getInvestigationResponseSchema,
        "GET",
        `/workspaces/${workspaceId}/investigations/${investigationId}`,
      ).then((result) => result.investigation),
    listFindings: (workspaceId, filters) => {
      const params = new URLSearchParams({ projectId: filters.projectId, environmentName: filters.environmentName });
      if (filters.source) params.set("source", filters.source);
      return request(
        options,
        listFindingsResponseSchema,
        "GET",
        `/workspaces/${workspaceId}/findings?${params.toString()}`,
      ).then((result) => result.findings);
    },
    getFinding: (workspaceId, findingId, filters) => {
      const params = new URLSearchParams({ projectId: filters.projectId, environmentName: filters.environmentName });
      return request(
        options,
        getFindingResponseSchema,
        "GET",
        `/workspaces/${workspaceId}/findings/${findingId}?${params.toString()}`,
      ).then((result) => result.finding);
    },
    updateFindingStatus: (workspaceId, findingId, input) =>
      request(
        options,
        updateFindingStatusResponseSchema,
        "POST",
        `/workspaces/${workspaceId}/findings/${findingId}/status`,
        input,
      ).then((result) => result.finding),
    listChecks: (workspaceId) =>
      request(options, listChecksResponseSchema, "GET", `/workspaces/${workspaceId}/checks`).then(
        (result) => result.checks,
      ),
    runOptimizationScan: (workspaceId, input) =>
      request(
        options,
        runOptimizationScanResponseSchema,
        "POST",
        `/workspaces/${workspaceId}/optimization-scans`,
        input,
      ).then((result) => result.findings),
    generateCorrection: (workspaceId, findingId, filters) => {
      const params = new URLSearchParams({ projectId: filters.projectId, environmentName: filters.environmentName });
      return request(
        options,
        generateCorrectionResponseSchema,
        "POST",
        `/workspaces/${workspaceId}/findings/${findingId}/generate-correction?${params.toString()}`,
      ).then((result) => result.finding);
    },
    getMonitoringConfig: (workspaceId, filters) => {
      const params = new URLSearchParams({ projectId: filters.projectId, environmentName: filters.environmentName });
      return request(
        options,
        getMonitoringConfigResponseSchema,
        "GET",
        `/workspaces/${workspaceId}/monitoring-config?${params.toString()}`,
      ).then((result) => result.config);
    },
    putMonitoringConfig: (workspaceId, input) =>
      request(
        options,
        putMonitoringConfigResponseSchema,
        "PUT",
        `/workspaces/${workspaceId}/monitoring-config`,
        input,
      ).then((result) => result.config),
  };
}
