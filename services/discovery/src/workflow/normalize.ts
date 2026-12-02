import { createDocumentClient, Table } from "@zerverless/aws";
import { loadDiscoveryServiceEnv } from "@zerverless/config";
import { createTelemetry } from "@zerverless/observability";
import type { RawCollectionResult, ResourceRelationship, WorkloadResource } from "@zerverless/workload-model";
import {
  apiGatewayToWorkloadResources,
  buildRelationships,
  cloudWatchToWorkloadResources,
  cognitoToWorkloadResources,
  dynamoDbToWorkloadResources,
  eventBridgeToWorkloadResources,
  lambdaToWorkloadResources,
  s3ToWorkloadResources,
  snsToWorkloadResources,
  sqsToWorkloadResources,
  stepFunctionsToWorkloadResources,
} from "@zerverless/workload-model";

import { DiscoveryRepository } from "../repositories/discovery-repository.js";

import { advanceDiscovery } from "./discovery-status.js";

export interface NormalizeInput {
  discoveryId: string;
  workspaceId: string;
  projectId: string;
  environmentName: string;
  awsConnectionId: string;
  roleArn: string;
  externalId: string;
  region: string;
  rawResults: RawCollectionResult[];
}

/**
 * Deliberately does NOT extend NormalizeInput: `rawResults` (every raw
 * AWS SDK-shaped resource across all ten services) must never leave this
 * Lambda's memory. Building relationships in the same invocation that
 * normalizes — rather than as a separate Step Functions task reading
 * `rawResults` from state — is what keeps it out of the Step Functions
 * state entirely. Carrying it even one hop (Normalize's own return value,
 * before a separate BuildRelationships task consumed it) was still enough
 * to trip the 256KB per-state-transition limit on an account with a few
 * hundred resources.
 */
export interface NormalizeOutput {
  discoveryId: string;
  workspaceId: string;
  projectId: string;
  environmentName: string;
  awsConnectionId: string;
  roleArn: string;
  externalId: string;
  region: string;
  resources: WorkloadResource[];
  relationships: ResourceRelationship[];
}

function mapService(result: RawCollectionResult): WorkloadResource[] {
  if (result.error) return [];
  switch (result.service) {
    case "lambda":
      return lambdaToWorkloadResources(result.resources as never);
    case "api-gateway":
      return apiGatewayToWorkloadResources(result.resources as never);
    case "dynamodb":
      return dynamoDbToWorkloadResources(result.resources as never);
    case "sqs":
      return sqsToWorkloadResources(result.resources as never);
    case "eventbridge":
      return eventBridgeToWorkloadResources(result.resources as never);
    case "cloudwatch":
      return cloudWatchToWorkloadResources(result.resources as never);
    case "step-functions":
      return stepFunctionsToWorkloadResources(result.resources as never);
    case "sns":
      return snsToWorkloadResources(result.resources as never);
    case "s3":
      return s3ToWorkloadResources(result.resources as never);
    case "cognito":
      return cognitoToWorkloadResources(result.resources as never);
    default:
      return [];
  }
}

export function createNormalizeHandler(deps: { discoveries: DiscoveryRepository }) {
  return async (input: NormalizeInput): Promise<NormalizeOutput> => {
    await advanceDiscovery(deps.discoveries, input.workspaceId, input.discoveryId, "normalizing");
    const resources = input.rawResults.flatMap(mapService);

    await advanceDiscovery(
      deps.discoveries,
      input.workspaceId,
      input.discoveryId,
      "building-relationships",
    );
    const relationships = buildRelationships(resources, input.rawResults);

    return {
      discoveryId: input.discoveryId,
      workspaceId: input.workspaceId,
      projectId: input.projectId,
      environmentName: input.environmentName,
      awsConnectionId: input.awsConnectionId,
      roleArn: input.roleArn,
      externalId: input.externalId,
      region: input.region,
      resources,
      relationships,
    };
  };
}

const env = loadDiscoveryServiceEnv();
createTelemetry("discovery-normalize");
const table = new Table(createDocumentClient(), env.TABLE_NAME, env.GSI1_NAME);

export const handler = createNormalizeHandler({ discoveries: new DiscoveryRepository(table) });
