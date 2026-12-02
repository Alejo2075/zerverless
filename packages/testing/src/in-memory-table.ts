import { ConditionalCheckFailedError } from "@zerverless/aws";
import type { TableClient, TableKey } from "@zerverless/aws";

type Item = Record<string, unknown> & {
  PK: string;
  SK: string;
  GSI1PK?: string;
  GSI1SK?: string;
};

/**
 * In-process stand-in for the shared DynamoDB table, used by `services/identity`'s
 * handler tests. Chosen over spinning up DynamoDB Local so tests run without Docker
 * or Java — it implements the same `TableClient` shape handler code depends on, so
 * swapping in the real `Table` (packages/aws) for an integration environment needs
 * no handler code changes.
 */
export class InMemoryTable implements TableClient {
  private readonly items = new Map<string, Item>();

  private itemKey(key: TableKey): string {
    return `${key.PK}#${key.SK}`;
  }

  get<T>(key: TableKey): Promise<T | undefined> {
    return Promise.resolve(this.items.get(this.itemKey(key)) as T | undefined);
  }

  putIfNotExists(item: Record<string, unknown>): Promise<void> {
    const typed = item as Item;
    const key = this.itemKey({ PK: typed.PK, SK: typed.SK });
    if (this.items.has(key)) {
      return Promise.reject(new ConditionalCheckFailedError());
    }
    this.items.set(key, typed);
    return Promise.resolve();
  }

  put(item: Record<string, unknown>): Promise<void> {
    const typed = item as Item;
    this.items.set(this.itemKey({ PK: typed.PK, SK: typed.SK }), typed);
    return Promise.resolve();
  }

  queryByPartitionKey<T>(pk: string, skBeginsWith?: string): Promise<T[]> {
    const results = [...this.items.values()].filter(
      (item) => item.PK === pk && (!skBeginsWith || item.SK.startsWith(skBeginsWith)),
    );
    return Promise.resolve(results as T[]);
  }

  delete(key: TableKey): Promise<void> {
    this.items.delete(this.itemKey(key));
    return Promise.resolve();
  }

  queryGsi1<T>(gsi1pk: string, gsi1skBeginsWith?: string): Promise<T[]> {
    const results = [...this.items.values()].filter(
      (item) =>
        item.GSI1PK === gsi1pk &&
        (!gsi1skBeginsWith || (item.GSI1SK ?? "").startsWith(gsi1skBeginsWith)),
    );
    return Promise.resolve(results as T[]);
  }

  /** Test-only escape hatch to seed or inspect state directly. */
  reset(): void {
    this.items.clear();
  }
}
