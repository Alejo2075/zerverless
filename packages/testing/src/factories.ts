import { randomUUID } from "node:crypto";

import type {
  AwsConnection,
  Environment,
  Membership,
  Project,
  User,
  Workspace,
} from "@zerverless/domain";
import { CURRENT_TEMPLATE_VERSION, DEFAULT_BOOTSTRAP_QUALIFIER, slugify } from "@zerverless/domain";

const now = () => new Date().toISOString();

export function makeUser(overrides: Partial<User> = {}): User {
  const id = overrides.id ?? `user_${randomUUID()}`;
  return {
    id,
    email: `${id}@example.com`,
    displayName: "Test User",
    createdAt: now(),
    ...overrides,
  };
}

export function makeWorkspace(overrides: Partial<Workspace> = {}): Workspace {
  const name = overrides.name ?? "Test Workspace";
  return {
    id: `ws_${randomUUID()}`,
    name,
    slug: slugify(name),
    type: "personal",
    ownerId: `user_${randomUUID()}`,
    createdAt: now(),
    ...overrides,
  };
}

export function makeMembership(overrides: Partial<Membership> = {}): Membership {
  return {
    workspaceId: `ws_${randomUUID()}`,
    userId: `user_${randomUUID()}`,
    role: "owner",
    invitedBy: null,
    joinedAt: now(),
    ...overrides,
  };
}

export function makeProject(overrides: Partial<Project> = {}): Project {
  const name = overrides.name ?? "Test Project";
  return {
    id: `proj_${randomUUID()}`,
    workspaceId: `ws_${randomUUID()}`,
    name,
    slug: slugify(name),
    createdAt: now(),
    ...overrides,
  };
}

export function makeEnvironment(overrides: Partial<Environment> = {}): Environment {
  return {
    projectId: `proj_${randomUUID()}`,
    workspaceId: `ws_${randomUUID()}`,
    name: "dev",
    status: "unconfigured",
    createdAt: now(),
    ...overrides,
  };
}

export function makeAwsConnection(overrides: Partial<AwsConnection> = {}): AwsConnection {
  const awsAccountId = overrides.awsAccountId ?? "123456789012";
  const suffix = "abc123";
  return {
    id: `conn_${randomUUID()}`,
    workspaceId: `ws_${randomUUID()}`,
    awsAccountId,
    displayName: "Test Account",
    readRoleArn: `arn:aws:iam::${awsAccountId}:role/ZerverlessReadRole-${suffix}`,
    deploymentRoleArn: `arn:aws:iam::${awsAccountId}:role/ZerverlessDeploymentRole-${suffix}`,
    externalId: "test-external-id",
    connectionSuffix: suffix,
    templateVersion: CURRENT_TEMPLATE_VERSION,
    bootstrapQualifier: DEFAULT_BOOTSTRAP_QUALIFIER,
    costExplorerEnabled: false,
    allowedRegions: ["eu-west-1"],
    status: "connected",
    createdAt: now(),
    createdBy: `user_${randomUUID()}`,
    ...overrides,
  };
}
