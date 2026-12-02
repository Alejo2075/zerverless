import {
  createConnectionsClient,
  createDeploymentClient,
  createDiscoveryClient,
  createGenerationClient,
  createIdentityClient,
  createInsightsClient,
} from "@zerverless/sdk";

import { getIdToken } from "../auth/session";

import { env } from "./env";

/** packages/sdk never knows tokens come from Cognito Hosted UI + PKCE rather
 * than any other mechanism — getAccessToken is just "the bearer token
 * getter" from the SDK's point of view (packages/sdk/src/client.ts). The ID
 * token, not the access token, goes here: services/identity's getAuthContext
 * (http/auth-context.ts) reads the `email` claim off the JWT, and Cognito
 * access tokens never carry profile claims like email — only ID tokens do. */
const clientOptions = {
  baseUrl: env.apiBaseUrl,
  getAccessToken: () => Promise.resolve(getIdToken()),
};

export const identityClient = createIdentityClient(clientOptions);

/** services/connections' AWS-connection routes (Phase 4 — Connect). */
export const connectionsClient = createConnectionsClient(clientOptions);

/** services/discovery's discovery/workload-model/drift routes (Phase 5 — Discover). */
export const discoveryClient = createDiscoveryClient(clientOptions);

/** services/generation's chat/generation routes (Phase 6 — Create). */
export const generationClient = createGenerationClient(clientOptions);

/** services/deployment's Change Plan lifecycle routes (Phase 7 — Deploy, ADR 027). */
export const deploymentClient = createDeploymentClient(clientOptions);

/** services/insights' Operate + Optimize routes (Phase 8/9, ADR 029). */
export const insightsClient = createInsightsClient(clientOptions);
