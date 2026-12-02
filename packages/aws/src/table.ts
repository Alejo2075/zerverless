import { DeleteCommand, GetCommand, PutCommand, QueryCommand } from "@aws-sdk/lib-dynamodb";
import type { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";

import { GSI1_NAME } from "./keys.js";
import type { TableKey } from "./keys.js";

export class ConditionalCheckFailedError extends Error {
  constructor(message = "Conditional check failed") {
    super(message);
    this.name = "ConditionalCheckFailedError";
  }
}

/**
 * The shape handlers depend on — implemented by `Table` against real DynamoDB,
 * and by `@zerverless/testing`'s `InMemoryTable` in tests, so handler code never
 * imports the AWS SDK directly.
 */
export interface TableClient {
  get<T>(key: TableKey): Promise<T | undefined>;
  putIfNotExists(item: Record<string, unknown>): Promise<void>;
  put(item: Record<string, unknown>): Promise<void>;
  delete(key: TableKey): Promise<void>;
  queryByPartitionKey<T>(pk: string, skBeginsWith?: string): Promise<T[]>;
  queryGsi1<T>(gsi1pk: string, gsi1skBeginsWith?: string): Promise<T[]>;
}

/**
 * Thin wrapper over the shared single-table (ADR 007/010). Deliberately minimal —
 * only the operations `services/identity` needs in Phase 3.
 */
export class Table implements TableClient {
  constructor(
    private readonly doc: DynamoDBDocumentClient,
    private readonly tableName: string,
    private readonly gsi1Name: string = GSI1_NAME,
  ) {}

  async get<T>(key: TableKey): Promise<T | undefined> {
    const result = await this.doc.send(new GetCommand({ TableName: this.tableName, Key: key }));
    return result.Item as T | undefined;
  }

  async putIfNotExists(item: Record<string, unknown>): Promise<void> {
    try {
      await this.doc.send(
        new PutCommand({
          TableName: this.tableName,
          Item: item,
          ConditionExpression: "attribute_not_exists(PK)",
        }),
      );
    } catch (error) {
      if (error instanceof Error && error.name === "ConditionalCheckFailedException") {
        throw new ConditionalCheckFailedError();
      }
      throw error;
    }
  }

  async put(item: Record<string, unknown>): Promise<void> {
    await this.doc.send(new PutCommand({ TableName: this.tableName, Item: item }));
  }

  async queryByPartitionKey<T>(pk: string, skBeginsWith?: string): Promise<T[]> {
    const result = await this.doc.send(
      new QueryCommand({
        TableName: this.tableName,
        KeyConditionExpression: skBeginsWith ? "PK = :pk AND begins_with(SK, :sk)" : "PK = :pk",
        ExpressionAttributeValues: skBeginsWith
          ? { ":pk": pk, ":sk": skBeginsWith }
          : { ":pk": pk },
      }),
    );
    return (result.Items ?? []) as T[];
  }

  async delete(key: TableKey): Promise<void> {
    await this.doc.send(new DeleteCommand({ TableName: this.tableName, Key: key }));
  }

  /**
   * GSI1 is overloaded across entity types by key prefix (ADR 010), so callers
   * sharing a partition with another entity must pass `gsi1skBeginsWith` —
   * an unfiltered query there returns another service's items.
   */
  async queryGsi1<T>(gsi1pk: string, gsi1skBeginsWith?: string): Promise<T[]> {
    const result = await this.doc.send(
      new QueryCommand({
        TableName: this.tableName,
        IndexName: this.gsi1Name,
        KeyConditionExpression: gsi1skBeginsWith
          ? "GSI1PK = :pk AND begins_with(GSI1SK, :sk)"
          : "GSI1PK = :pk",
        ExpressionAttributeValues: gsi1skBeginsWith
          ? { ":pk": gsi1pk, ":sk": gsi1skBeginsWith }
          : { ":pk": gsi1pk },
      }),
    );
    return (result.Items ?? []) as T[];
  }
}
