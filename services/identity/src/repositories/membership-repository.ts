import { membershipKey, membershipPartitionKey, membershipReverseGsi1Pk } from "@zerverless/aws";
import type { TableClient } from "@zerverless/aws";
import type { Membership } from "@zerverless/domain";

interface MembershipItem extends Membership {
  PK: string;
  SK: string;
  GSI1PK: string;
  GSI1SK: string;
  [key: string]: unknown;
}

function toItem(membership: Membership): MembershipItem {
  return {
    ...membership,
    ...membershipKey(membership.workspaceId, membership.userId),
    GSI1PK: membershipReverseGsi1Pk(membership.userId),
    GSI1SK: `WORKSPACE#${membership.workspaceId}`,
  };
}

function fromItem(item: MembershipItem): Membership {
  return {
    workspaceId: item.workspaceId,
    userId: item.userId,
    role: item.role,
    invitedBy: item.invitedBy,
    joinedAt: item.joinedAt,
  };
}

export class MembershipRepository {
  constructor(private readonly table: TableClient) {}

  async get(workspaceId: string, userId: string): Promise<Membership | undefined> {
    const item = await this.table.get<MembershipItem>(membershipKey(workspaceId, userId));
    return item ? fromItem(item) : undefined;
  }

  /** Every member of a workspace — used for last-owner checks and member listing. */
  async listForWorkspace(workspaceId: string): Promise<Membership[]> {
    const items = await this.table.queryByPartitionKey<MembershipItem>(
      membershipPartitionKey(workspaceId),
    );
    return items.map(fromItem);
  }

  /** Every workspace a user belongs to — the reverse lookup used on sign-in. */
  async listForUser(userId: string): Promise<Membership[]> {
    const items = await this.table.queryGsi1<MembershipItem>(membershipReverseGsi1Pk(userId));
    return items.map(fromItem);
  }

  async create(membership: Membership): Promise<void> {
    await this.table.putIfNotExists(toItem(membership));
  }

  /** Full-item overwrite — used for role changes, since `TableClient` has no partial-update helper. */
  async save(membership: Membership): Promise<void> {
    await this.table.put(toItem(membership));
  }

  async remove(workspaceId: string, userId: string): Promise<void> {
    await this.table.delete(membershipKey(workspaceId, userId));
  }
}
