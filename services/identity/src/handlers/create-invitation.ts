import { randomUUID } from "node:crypto";

import type { SESv2Client } from "@aws-sdk/client-sesv2";
import { assertWorkspaceRole } from "@zerverless/auth";
import { createDocumentClient, createSesClient, sendEmail, Table } from "@zerverless/aws";
import { loadIdentityServiceEnv } from "@zerverless/config";
import { createInvitationRequestSchema } from "@zerverless/contracts";
import type { CreateInvitationResponse } from "@zerverless/contracts";
import { assertCanManageRole, INVITATION_EXPIRY_DAYS, type WorkspaceRole } from "@zerverless/domain";
import type { WorkspaceInvitation } from "@zerverless/domain";
import { BadRequestError, ConflictError, getAuthContext, jsonResponse, withErrorHandling } from "@zerverless/http";
import { createTelemetry } from "@zerverless/observability";
import type { APIGatewayProxyEventV2WithJWTAuthorizer } from "aws-lambda";

import { InvitationRepository } from "../repositories/invitation-repository.js";
import { MembershipRepository } from "../repositories/membership-repository.js";
import { UserRepository } from "../repositories/user-repository.js";

interface Deps {
  memberships: MembershipRepository;
  users: UserRepository;
  invitations: InvitationRepository;
  ses: SESv2Client;
  fromAddress: string;
  platformUrl: string;
}

/**
 * Always creates a `WorkspaceInvitation` record — even when it resolves
 * immediately — so the workspace's invitations list has one consistent
 * history regardless of timing. If the invitee already has a Zerverless
 * account, membership is granted right away (no accept step); otherwise the
 * invitation stays "pending" and an email carries the accept link, and
 * `services/identity`'s PostConfirmation trigger auto-accepts it the moment
 * they finish signing up (see post-confirmation.ts).
 */
export function createCreateInvitationHandler(deps: Deps) {
  return async (event: APIGatewayProxyEventV2WithJWTAuthorizer) => {
    const auth = getAuthContext(event);
    const workspaceId = event.pathParameters?.workspaceId;
    if (!workspaceId) {
      throw new BadRequestError("MISSING_WORKSPACE_ID", "workspaceId path parameter is required.");
    }

    const callerMembership = await deps.memberships.get(workspaceId, auth.userId);
    assertWorkspaceRole(callerMembership, "admin");

    const body = createInvitationRequestSchema.parse(JSON.parse(event.body ?? "{}"));
    assertCanManageRole((callerMembership as { role: WorkspaceRole }).role, undefined, body.role);
    const now = new Date();
    const nowIso = now.toISOString();

    const invitee = await deps.users.findByEmail(body.email);
    if (invitee) {
      const existing = await deps.memberships.get(workspaceId, invitee.id);
      if (existing) {
        throw new ConflictError("ALREADY_A_MEMBER", `${body.email} is already a member of this workspace.`);
      }
    }

    const invitation: WorkspaceInvitation = {
      id: `inv_${randomUUID()}`,
      workspaceId,
      email: body.email,
      role: body.role,
      invitedBy: auth.userId,
      status: "pending",
      createdAt: nowIso,
      expiresAt: new Date(now.getTime() + INVITATION_EXPIRY_DAYS * 24 * 60 * 60 * 1000).toISOString(),
    };
    await deps.invitations.create(invitation);

    let membershipCreated = false;
    if (invitee) {
      await deps.memberships.create({
        workspaceId,
        userId: invitee.id,
        role: body.role,
        invitedBy: auth.userId,
        joinedAt: nowIso,
      });
      invitation.status = "accepted";
      invitation.acceptedAt = nowIso;
      await deps.invitations.save(invitation);
      membershipCreated = true;
    } else if (deps.fromAddress) {
      // No sender configured (ADR 036): the invitation still works — the
      // invitee signs up with this email and PostConfirmation grants access.
      const acceptUrl = `${deps.platformUrl}/invitations/accept?workspaceId=${encodeURIComponent(workspaceId)}&invitationId=${encodeURIComponent(invitation.id)}`;
      await sendEmail(deps.ses, {
        from: deps.fromAddress,
        to: body.email,
        subject: "You've been invited to a Zerverless workspace",
        text: [
          `${auth.email} invited you to join their Zerverless workspace as a ${body.role}.`,
          "",
          `Accept the invitation: ${acceptUrl}`,
          "",
          `If you don't already have a Zerverless account, you'll be able to create one first — use the same email address this invitation was sent to (${body.email}).`,
          "",
          `This invitation expires in ${INVITATION_EXPIRY_DAYS} days.`,
        ].join("\n"),
      });
    }

    const response: CreateInvitationResponse = { invitation, membershipCreated };
    return jsonResponse(201, response);
  };
}

const env = loadIdentityServiceEnv();
const { logger } = createTelemetry("identity-create-invitation");
const table = new Table(createDocumentClient(), env.TABLE_NAME, env.GSI1_NAME);

export const handler = withErrorHandling(
  "services/identity",
  logger,
  createCreateInvitationHandler({
    memberships: new MembershipRepository(table),
    users: new UserRepository(table),
    invitations: new InvitationRepository(table),
    ses: createSesClient(),
    fromAddress: env.EMAIL_FROM_ADDRESS,
    platformUrl: env.PLATFORM_URL,
  }),
);
