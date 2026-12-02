import {
  acceptInvitationResponseSchema,
  createInvitationResponseSchema,
  deleteWorkspaceResponseSchema,
  environmentResponseSchema,
  listInvitationsResponseSchema,
  listMembersResponseSchema,
  listProjectsResponseSchema,
  listWorkspacesResponseSchema,
  projectWithEnvironmentsResponseSchema,
  removeMemberResponseSchema,
  revokeInvitationResponseSchema,
  updateMemberRoleResponseSchema,
  updateWorkspaceResponseSchema,
  workspaceResponseSchema,
} from "@zerverless/contracts";
import type {
  AssignEnvironmentAccountRequest,
  CreateInvitationRequest,
  CreateInvitationResponse,
  CreateProjectRequest,
  CreateWorkspaceRequest,
  EnvironmentResponse,
  InvitationResponse,
  ListInvitationsResponse,
  ListMembersResponse,
  ListProjectsResponse,
  ListWorkspacesResponse,
  MembershipResponse,
  ProjectWithEnvironmentsResponse,
  UpdateMemberRoleRequest,
  UpdateWorkspaceRequest,
  WorkspaceResponse,
} from "@zerverless/contracts";

import type { SdkClientOptions } from "./http.js";
import { request } from "./http.js";

export type IdentityClientOptions = SdkClientOptions;

export interface IdentityClient {
  createWorkspace(input: CreateWorkspaceRequest): Promise<WorkspaceResponse>;
  listWorkspaces(): Promise<ListWorkspacesResponse>;
  updateWorkspace(workspaceId: string, input: UpdateWorkspaceRequest): Promise<WorkspaceResponse>;
  deleteWorkspace(workspaceId: string): Promise<void>;
  createProject(
    workspaceId: string,
    input: CreateProjectRequest,
  ): Promise<ProjectWithEnvironmentsResponse>;
  listProjects(workspaceId: string): Promise<ListProjectsResponse>;
  getProject(workspaceId: string, projectId: string): Promise<ProjectWithEnvironmentsResponse>;
  /** Phase 4 — Connect. Lives on services/identity because Environment is its entity (ADR 007). */
  assignEnvironmentAccount(
    workspaceId: string,
    projectId: string,
    environmentName: string,
    input: AssignEnvironmentAccountRequest,
  ): Promise<EnvironmentResponse>;

  // --- Members ---
  listMembers(workspaceId: string): Promise<ListMembersResponse>;
  updateMemberRole(
    workspaceId: string,
    userId: string,
    input: UpdateMemberRoleRequest,
  ): Promise<MembershipResponse>;
  removeMember(workspaceId: string, userId: string): Promise<void>;

  // --- Invitations ---
  createInvitation(workspaceId: string, input: CreateInvitationRequest): Promise<CreateInvitationResponse>;
  listInvitations(workspaceId: string): Promise<ListInvitationsResponse>;
  revokeInvitation(workspaceId: string, invitationId: string): Promise<InvitationResponse>;
  acceptInvitation(workspaceId: string, invitationId: string): Promise<MembershipResponse>;
}

/**
 * Typed client for every endpoint services/identity exposes. Every response
 * is validated at runtime against the same Zod schema the backend was built
 * from — a change on one side that isn't reflected on the other fails loudly
 * here instead of silently misrendering in Track A.
 */
export function createIdentityClient(options: IdentityClientOptions): IdentityClient {
  return {
    createWorkspace: (input) =>
      request(options, workspaceResponseSchema, "POST", "/workspaces", input),
    listWorkspaces: () => request(options, listWorkspacesResponseSchema, "GET", "/workspaces"),
    updateWorkspace: (workspaceId, input) =>
      request(options, updateWorkspaceResponseSchema, "PATCH", `/workspaces/${workspaceId}`, input).then(
        (result) => result.workspace,
      ),
    deleteWorkspace: (workspaceId) =>
      request(options, deleteWorkspaceResponseSchema, "DELETE", `/workspaces/${workspaceId}`).then(
        () => undefined,
      ),
    createProject: (workspaceId, input) =>
      request(
        options,
        projectWithEnvironmentsResponseSchema,
        "POST",
        `/workspaces/${workspaceId}/projects`,
        input,
      ),
    listProjects: (workspaceId) =>
      request(options, listProjectsResponseSchema, "GET", `/workspaces/${workspaceId}/projects`),
    getProject: (workspaceId, projectId) =>
      request(
        options,
        projectWithEnvironmentsResponseSchema,
        "GET",
        `/workspaces/${workspaceId}/projects/${projectId}`,
      ),
    assignEnvironmentAccount: (workspaceId, projectId, environmentName, input) =>
      request(
        options,
        environmentResponseSchema,
        "PUT",
        `/workspaces/${workspaceId}/projects/${projectId}/environments/${environmentName}/aws-account`,
        input,
      ),

    listMembers: (workspaceId) =>
      request(options, listMembersResponseSchema, "GET", `/workspaces/${workspaceId}/members`),
    updateMemberRole: (workspaceId, userId, input) =>
      request(
        options,
        updateMemberRoleResponseSchema,
        "POST",
        `/workspaces/${workspaceId}/members/${userId}/role`,
        input,
      ).then((result) => result.membership),
    removeMember: (workspaceId, userId) =>
      request(
        options,
        removeMemberResponseSchema,
        "DELETE",
        `/workspaces/${workspaceId}/members/${userId}`,
      ).then(() => undefined),

    createInvitation: (workspaceId, input) =>
      request(
        options,
        createInvitationResponseSchema,
        "POST",
        `/workspaces/${workspaceId}/invitations`,
        input,
      ),
    listInvitations: (workspaceId) =>
      request(options, listInvitationsResponseSchema, "GET", `/workspaces/${workspaceId}/invitations`),
    revokeInvitation: (workspaceId, invitationId) =>
      request(
        options,
        revokeInvitationResponseSchema,
        "POST",
        `/workspaces/${workspaceId}/invitations/${invitationId}/revoke`,
      ).then((result) => result.invitation),
    acceptInvitation: (workspaceId, invitationId) =>
      request(
        options,
        acceptInvitationResponseSchema,
        "POST",
        `/workspaces/${workspaceId}/invitations/${invitationId}/accept`,
      ).then((result) => result.membership),
  };
}
