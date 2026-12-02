import {
  awsConnectionResponseSchema,
  awsConnectionSetupResponseSchema,
  deleteAwsConnectionResponseSchema,
  listAwsConnectionsResponseSchema,
} from "@zerverless/contracts";
import type {
  AwsConnectionResponse,
  AwsConnectionSetupResponse,
  CreateAwsConnectionRequest,
  DeleteAwsConnectionResponse,
  ListAwsConnectionsResponse,
  UpdateAwsConnectionRequest,
} from "@zerverless/contracts";

import type { SdkClientOptions } from "./http.js";
import { request } from "./http.js";

export type ConnectionsClientOptions = SdkClientOptions;

export interface ConnectionsClient {
  createAwsConnection(
    workspaceId: string,
    input: CreateAwsConnectionRequest,
  ): Promise<AwsConnectionSetupResponse>;
  listAwsConnections(workspaceId: string): Promise<ListAwsConnectionsResponse>;
  getAwsConnection(workspaceId: string, connectionId: string): Promise<AwsConnectionSetupResponse>;
  updateAwsConnection(
    workspaceId: string,
    connectionId: string,
    input: UpdateAwsConnectionRequest,
  ): Promise<AwsConnectionSetupResponse>;
  deleteAwsConnection(
    workspaceId: string,
    connectionId: string,
  ): Promise<DeleteAwsConnectionResponse>;
  validateAwsConnection(workspaceId: string, connectionId: string): Promise<AwsConnectionResponse>;
}

/**
 * Typed client for every endpoint `services/connections` exposes (Phase 4 —
 * Connect): AWS account connections and validation. Same
 * runtime-validated-response discipline as `createIdentityClient`.
 */
export function createConnectionsClient(options: ConnectionsClientOptions): ConnectionsClient {
  return {
    createAwsConnection: (workspaceId, input) =>
      request(
        options,
        awsConnectionSetupResponseSchema,
        "POST",
        `/workspaces/${workspaceId}/aws-connections`,
        input,
      ),
    listAwsConnections: (workspaceId) =>
      request(
        options,
        listAwsConnectionsResponseSchema,
        "GET",
        `/workspaces/${workspaceId}/aws-connections`,
      ),
    getAwsConnection: (workspaceId, connectionId) =>
      request(
        options,
        awsConnectionSetupResponseSchema,
        "GET",
        `/workspaces/${workspaceId}/aws-connections/${connectionId}`,
      ),
    updateAwsConnection: (workspaceId, connectionId, input) =>
      request(
        options,
        awsConnectionSetupResponseSchema,
        "PUT",
        `/workspaces/${workspaceId}/aws-connections/${connectionId}`,
        input,
      ),
    deleteAwsConnection: (workspaceId, connectionId) =>
      request(
        options,
        deleteAwsConnectionResponseSchema,
        "DELETE",
        `/workspaces/${workspaceId}/aws-connections/${connectionId}`,
      ),
    validateAwsConnection: (workspaceId, connectionId) =>
      request(
        options,
        awsConnectionResponseSchema,
        "POST",
        `/workspaces/${workspaceId}/aws-connections/${connectionId}/validate`,
      ),
  };
}
