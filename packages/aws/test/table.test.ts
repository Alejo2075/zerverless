import type { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";
import { describe, expect, it, vi } from "vitest";

import { Table } from "../src/table.js";

describe("Table queries", () => {
  it("follows LastEvaluatedKey until every page is read", async () => {
    const send = vi
      .fn()
      .mockResolvedValueOnce({
        Items: [{ id: 1 }, { id: 2 }],
        LastEvaluatedKey: { PK: "p", SK: "2" },
      })
      .mockResolvedValueOnce({ Items: [{ id: 3 }], LastEvaluatedKey: { PK: "p", SK: "3" } })
      .mockResolvedValueOnce({ Items: [{ id: 4 }] });
    const table = new Table({ send } as unknown as DynamoDBDocumentClient, "t", "GSI1");

    const items = await table.queryByPartitionKey<{ id: number }>("p");

    expect(items.map((item) => item.id)).toEqual([1, 2, 3, 4]);
    expect(send).toHaveBeenCalledTimes(3);
    const lastCall = send.mock.calls[2]?.[0] as { input: { ExclusiveStartKey?: unknown } };
    expect(lastCall.input.ExclusiveStartKey).toEqual({ PK: "p", SK: "3" });
  });

  it("paginates GSI1 queries too", async () => {
    const send = vi
      .fn()
      .mockResolvedValueOnce({ Items: [{ id: 1 }], LastEvaluatedKey: { GSI1PK: "g" } })
      .mockResolvedValueOnce({ Items: [{ id: 2 }] });
    const table = new Table({ send } as unknown as DynamoDBDocumentClient, "t", "GSI1");

    expect(await table.queryGsi1("g")).toHaveLength(2);
    const firstCall = send.mock.calls[0]?.[0] as { input: { IndexName?: string } };
    expect(firstCall.input.IndexName).toBe("GSI1");
  });
});
