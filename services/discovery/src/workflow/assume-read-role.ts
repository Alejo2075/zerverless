import { assumeCustomerRole, createDocumentClient, Table } from "@zerverless/aws";
import { loadDiscoveryServiceEnv } from "@zerverless/config";
import { createTelemetry } from "@zerverless/observability";

import { DiscoveryRepository } from "../repositories/discovery-repository.js";

import { advanceDiscovery } from "./discovery-status.js";

export interface AssumeReadRoleInput {
  discoveryId: string;
  workspaceId: string;
  projectId: string;
  environmentName: string;
  awsConnectionId: string;
  roleArn: string;
  externalId: string;
  region: string;
}

/**
 * Only verifies the role is assumable — the session itself is discarded
 * immediately after (ADR 004: nothing here persists, caches, or logs a
 * credential). Every later task re-assumes its own short-lived session from
 * `roleArn`/`externalId`/`region`, which are not secrets and are the only
 * AWS-access fields that flow through the Step Functions execution input.
 */
export function createAssumeReadRoleHandler(deps: { discoveries: DiscoveryRepository }) {
  return async (input: AssumeReadRoleInput): Promise<AssumeReadRoleInput> => {
    await advanceDiscovery(deps.discoveries, input.workspaceId, input.discoveryId, "assuming-role");

    await assumeCustomerRole({
      roleArn: input.roleArn,
      externalId: input.externalId,
      region: input.region,
      sessionName: `zerverless-discovery-${input.discoveryId}`,
    });

    await advanceDiscovery(deps.discoveries, input.workspaceId, input.discoveryId, "collecting");
    return input;
  };
}

const env = loadDiscoveryServiceEnv();
createTelemetry("discovery-assume-read-role");
const table = new Table(createDocumentClient(), env.TABLE_NAME, env.GSI1_NAME);

export const handler = createAssumeReadRoleHandler({ discoveries: new DiscoveryRepository(table) });
