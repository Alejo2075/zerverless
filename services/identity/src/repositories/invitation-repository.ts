import {
  invitationKey,
  invitationPartitionKey,
  invitationPendingEmailGsi1Pk,
  invitationPendingEmailGsi1Sk,
} from "@zerverless/aws";
import type { TableClient } from "@zerverless/aws";
import type { WorkspaceInvitation } from "@zerverless/domain";

interface InvitationItem extends WorkspaceInvitation {
  PK: string;
  SK: string;
  GSI1PK?: string;
  GSI1SK?: string;
  [key: string]: unknown;
}

/** GSI1 fields are only present while `status === "pending"` (sparse index — see invitationPendingEmailGsi1Pk's doc comment in packages/aws/src/keys.ts). */
function toItem(invitation: WorkspaceInvitation): InvitationItem {
  const item: InvitationItem = { ...invitation, ...invitationKey(invitation.workspaceId, invitation.id) };
  if (invitation.status === "pending") {
    item.GSI1PK = invitationPendingEmailGsi1Pk(invitation.email);
    item.GSI1SK = invitationPendingEmailGsi1Sk(invitation.id);
  }
  return item;
}

function fromItem(item: InvitationItem): WorkspaceInvitation {
  return {
    id: item.id,
    workspaceId: item.workspaceId,
    email: item.email,
    role: item.role,
    invitedBy: item.invitedBy,
    status: item.status,
    createdAt: item.createdAt,
    expiresAt: item.expiresAt,
    acceptedAt: item.acceptedAt,
  };
}

export class InvitationRepository {
  constructor(private readonly table: TableClient) {}

  async get(workspaceId: string, invitationId: string): Promise<WorkspaceInvitation | undefined> {
    const item = await this.table.get<InvitationItem>(invitationKey(workspaceId, invitationId));
    return item ? fromItem(item) : undefined;
  }

  /** Every still-pending invitation for an email, across every workspace — the PostConfirmation trigger's auto-accept lookup. */
  async findPendingByEmail(email: string): Promise<WorkspaceInvitation[]> {
    const items = await this.table.queryGsi1<InvitationItem>(invitationPendingEmailGsi1Pk(email));
    return items.map(fromItem);
  }

  async listForWorkspace(workspaceId: string): Promise<WorkspaceInvitation[]> {
    const items = await this.table.queryByPartitionKey<InvitationItem>(
      invitationPartitionKey(workspaceId),
    );
    return items.map(fromItem);
  }

  async create(invitation: WorkspaceInvitation): Promise<void> {
    await this.table.putIfNotExists(toItem(invitation));
  }

  /** Full-item overwrite for status transitions (pending → accepted/revoked/expired) — drops GSI1PK/GSI1SK once no longer pending. */
  async save(invitation: WorkspaceInvitation): Promise<void> {
    await this.table.put(toItem(invitation));
  }

  async remove(workspaceId: string, invitationId: string): Promise<void> {
    await this.table.delete(invitationKey(workspaceId, invitationId));
  }
}
