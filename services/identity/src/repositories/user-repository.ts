import { ConditionalCheckFailedError, userEmailGsi1Pk, userKey } from "@zerverless/aws";
import type { TableClient } from "@zerverless/aws";
import type { User } from "@zerverless/domain";

interface UserItem extends User {
  PK: string;
  SK: string;
  GSI1PK: string;
  [key: string]: unknown;
}

function toItem(user: User): UserItem {
  return {
    ...user,
    PK: userKey(user.id).PK,
    SK: userKey(user.id).SK,
    GSI1PK: userEmailGsi1Pk(user.email),
  };
}

function fromItem(item: UserItem): User {
  return {
    id: item.id,
    email: item.email,
    displayName: item.displayName,
    createdAt: item.createdAt,
  };
}

export class UserRepository {
  constructor(private readonly table: TableClient) {}

  async get(userId: string): Promise<User | undefined> {
    const item = await this.table.get<UserItem>(userKey(userId));
    return item ? fromItem(item) : undefined;
  }

  async findByEmail(email: string): Promise<User | undefined> {
    const items = await this.table.queryGsi1<UserItem>(userEmailGsi1Pk(email));
    return items[0] ? fromItem(items[0]) : undefined;
  }

  /**
   * Idempotent — safe to call from both the PostConfirmation Cognito trigger
   * and the GitHub code-exchange handler, since a user only needs to exist once.
   */
  async ensure(user: User): Promise<void> {
    try {
      await this.table.putIfNotExists(toItem(user));
    } catch (error) {
      if (error instanceof ConditionalCheckFailedError) return;
      throw error;
    }
  }
}
