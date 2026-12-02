import {
  downloadGeneratedProjectResponseSchema,
  getGeneratedFileResponseSchema,
  getGeneratedProjectResponseSchema,
  getGenerationSessionResponseSchema,
  sendGenerationMessageResponseSchema,
  startGenerationSessionResponseSchema,
  startGenerationResponseSchema,
} from "@zerverless/contracts";
import type {
  DownloadGeneratedProjectResponse,
  GeneratedProjectResponse,
  GenerationSessionResponse,
  GetGeneratedFileResponse,
  SendGenerationMessageRequest,
  StartGenerationSessionRequest,
} from "@zerverless/contracts";

import type { SdkClientOptions } from "./http.js";
import { request } from "./http.js";

export type GenerationClientOptions = SdkClientOptions;

export interface GenerationClient {
  startGenerationSession(
    workspaceId: string,
    input: StartGenerationSessionRequest,
  ): Promise<GenerationSessionResponse>;
  sendGenerationMessage(
    workspaceId: string,
    sessionId: string,
    input: SendGenerationMessageRequest,
  ): Promise<GenerationSessionResponse>;
  getGenerationSession(workspaceId: string, sessionId: string): Promise<GenerationSessionResponse>;
  startGeneration(workspaceId: string, sessionId: string): Promise<GeneratedProjectResponse>;
  getGeneratedProject(workspaceId: string, generatedProjectId: string): Promise<GeneratedProjectResponse>;
  getGeneratedFile(
    workspaceId: string,
    generatedProjectId: string,
    path: string,
  ): Promise<GetGeneratedFileResponse>;
  downloadGeneratedProject(
    workspaceId: string,
    generatedProjectId: string,
  ): Promise<DownloadGeneratedProjectResponse>;
}

/**
 * Typed client for every endpoint `services/generation` exposes (Phase 6 —
 * Create, ADR 021/025/026). Deploy moved to `createDeploymentClient` (ADR
 * 027) — this client no longer has a deploy method.
 */
export function createGenerationClient(options: GenerationClientOptions): GenerationClient {
  return {
    startGenerationSession: (workspaceId, input) =>
      request(
        options,
        startGenerationSessionResponseSchema,
        "POST",
        `/workspaces/${workspaceId}/generation-sessions`,
        input,
      ).then((result) => result.session),
    sendGenerationMessage: (workspaceId, sessionId, input) =>
      request(
        options,
        sendGenerationMessageResponseSchema,
        "POST",
        `/workspaces/${workspaceId}/generation-sessions/${sessionId}/messages`,
        input,
      ).then((result) => result.session),
    getGenerationSession: (workspaceId, sessionId) =>
      request(
        options,
        getGenerationSessionResponseSchema,
        "GET",
        `/workspaces/${workspaceId}/generation-sessions/${sessionId}`,
      ).then((result) => result.session),
    startGeneration: (workspaceId, sessionId) =>
      request(
        options,
        startGenerationResponseSchema,
        "POST",
        `/workspaces/${workspaceId}/generation-sessions/${sessionId}/generate`,
      ).then((result) => result.generatedProject),
    getGeneratedProject: (workspaceId, generatedProjectId) =>
      request(
        options,
        getGeneratedProjectResponseSchema,
        "GET",
        `/workspaces/${workspaceId}/generated-projects/${generatedProjectId}`,
      ).then((result) => result.generatedProject),
    getGeneratedFile: (workspaceId, generatedProjectId, path) =>
      request(
        options,
        getGeneratedFileResponseSchema,
        "GET",
        `/workspaces/${workspaceId}/generated-projects/${generatedProjectId}/files?path=${encodeURIComponent(path)}`,
      ),
    downloadGeneratedProject: (workspaceId, generatedProjectId) =>
      request(
        options,
        downloadGeneratedProjectResponseSchema,
        "GET",
        `/workspaces/${workspaceId}/generated-projects/${generatedProjectId}/download`,
      ),
  };
}
