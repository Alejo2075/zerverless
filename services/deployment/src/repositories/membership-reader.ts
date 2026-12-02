import { membershipKey } from "@zerverless/aws";
import type { TableClient } from "@zerverless/aws";
import type { Membership } from "@zerverless/domain";

/** Read-only view of `services/identity`'s Membership entity — the workspace boundary check every handler here performs (ADR 007). */
export class MembershipReader {
  constructor(private readonly table: TableClient) {}

  async get(workspaceId: string, userId: string): Promise<Membership | undefined> {
    return this.table.get<Membership>(membershipKey(workspaceId, userId));
  }
}
