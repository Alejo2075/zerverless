import {
  emailSchema,
  workspaceNameSchema,
  workspaceRoleSchema,
  workspaceTypeSchema,
} from "@zerverless/validation";
import { z } from "zod";

export const createWorkspaceRequestSchema = z.object({
  name: workspaceNameSchema,
  type: workspaceTypeSchema,
});
export type CreateWorkspaceRequest = z.infer<typeof createWorkspaceRequestSchema>;

export const workspaceResponseSchema = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
  type: workspaceTypeSchema,
  ownerId: z.string(),
  createdAt: z.string(),
});
export type WorkspaceResponse = z.infer<typeof workspaceResponseSchema>;

/** A workspace as seen by the caller — includes the caller's own role in it. */
export const workspaceSummarySchema = workspaceResponseSchema.extend({
  role: workspaceRoleSchema,
});
export type WorkspaceSummary = z.infer<typeof workspaceSummarySchema>;

export const listWorkspacesResponseSchema = z.object({
  workspaces: z.array(workspaceSummarySchema),
});
export type ListWorkspacesResponse = z.infer<typeof listWorkspacesResponseSchema>;

// --- Settings ---

export const updateWorkspaceRequestSchema = z.object({ name: workspaceNameSchema });
export type UpdateWorkspaceRequest = z.infer<typeof updateWorkspaceRequestSchema>;

export const updateWorkspaceResponseSchema = z.object({ workspace: workspaceResponseSchema });
export type UpdateWorkspaceResponse = z.infer<typeof updateWorkspaceResponseSchema>;

export const deleteWorkspaceResponseSchema = z.object({ ok: z.literal(true) });
export type DeleteWorkspaceResponse = z.infer<typeof deleteWorkspaceResponseSchema>;

export const membershipResponseSchema = z.object({
  userId: z.string(),
  email: z.string(),
  role: workspaceRoleSchema,
  joinedAt: z.string(),
});
export type MembershipResponse = z.infer<typeof membershipResponseSchema>;

// --- Members ---

export const memberResponseSchema = z.object({
  userId: z.string(),
  email: z.string(),
  displayName: z.string(),
  role: workspaceRoleSchema,
  joinedAt: z.string(),
});
export type MemberResponse = z.infer<typeof memberResponseSchema>;

export const listMembersResponseSchema = z.object({
  members: z.array(memberResponseSchema),
});
export type ListMembersResponse = z.infer<typeof listMembersResponseSchema>;

export const updateMemberRoleRequestSchema = z.object({ role: workspaceRoleSchema });
export type UpdateMemberRoleRequest = z.infer<typeof updateMemberRoleRequestSchema>;

export const updateMemberRoleResponseSchema = z.object({ membership: membershipResponseSchema });
export type UpdateMemberRoleResponse = z.infer<typeof updateMemberRoleResponseSchema>;

export const removeMemberResponseSchema = z.object({ ok: z.literal(true) });
export type RemoveMemberResponse = z.infer<typeof removeMemberResponseSchema>;

// --- Invitations ---

export const invitationStatusSchema = z.enum(["pending", "accepted", "revoked", "expired"]);

export const invitationResponseSchema = z.object({
  id: z.string(),
  workspaceId: z.string(),
  email: z.string(),
  role: workspaceRoleSchema,
  invitedBy: z.string(),
  status: invitationStatusSchema,
  createdAt: z.string(),
  expiresAt: z.string(),
  acceptedAt: z.string().optional(),
});
export type InvitationResponse = z.infer<typeof invitationResponseSchema>;

export const createInvitationRequestSchema = z.object({
  email: emailSchema,
  role: workspaceRoleSchema,
});
export type CreateInvitationRequest = z.infer<typeof createInvitationRequestSchema>;

/** `membershipCreated` tells the caller whether this resolved immediately (the invitee already had an account) or is waiting on them to sign up. */
export const createInvitationResponseSchema = z.object({
  invitation: invitationResponseSchema,
  membershipCreated: z.boolean(),
});
export type CreateInvitationResponse = z.infer<typeof createInvitationResponseSchema>;

export const listInvitationsResponseSchema = z.object({
  invitations: z.array(invitationResponseSchema),
});
export type ListInvitationsResponse = z.infer<typeof listInvitationsResponseSchema>;

export const revokeInvitationResponseSchema = z.object({ invitation: invitationResponseSchema });
export type RevokeInvitationResponse = z.infer<typeof revokeInvitationResponseSchema>;

export const acceptInvitationResponseSchema = z.object({ membership: membershipResponseSchema });
export type AcceptInvitationResponse = z.infer<typeof acceptInvitationResponseSchema>;
