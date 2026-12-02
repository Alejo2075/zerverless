import { describe, expect, it } from "vitest";

import { InMemoryTable } from "../src/in-memory-table.js";

describe("InMemoryTable", () => {
  it("round-trips an item through put and get", async () => {
    const table = new InMemoryTable();
    await table.put({ PK: "USER#1", SK: "PROFILE", email: "a@example.com" });
    expect(await table.get({ PK: "USER#1", SK: "PROFILE" })).toMatchObject({
      email: "a@example.com",
    });
  });

  it("rejects putIfNotExists when the key already exists", async () => {
    const table = new InMemoryTable();
    await table.putIfNotExists({ PK: "USER#1", SK: "PROFILE" });
    await expect(table.putIfNotExists({ PK: "USER#1", SK: "PROFILE" })).rejects.toThrow(
      "Conditional check failed",
    );
  });

  it("queries by partition key with an optional sort-key prefix", async () => {
    const table = new InMemoryTable();
    await table.put({ PK: "WORKSPACE#1#ENVIRONMENT", SK: "PROJECT#a#ENV#dev" });
    await table.put({ PK: "WORKSPACE#1#ENVIRONMENT", SK: "PROJECT#a#ENV#prod" });
    await table.put({ PK: "WORKSPACE#1#ENVIRONMENT", SK: "PROJECT#b#ENV#dev" });

    const forProjectA = await table.queryByPartitionKey(
      "WORKSPACE#1#ENVIRONMENT",
      "PROJECT#a#ENV#",
    );
    expect(forProjectA).toHaveLength(2);
  });

  it("queries GSI1 by GSI1PK", async () => {
    const table = new InMemoryTable();
    await table.put({ PK: "USER#1", SK: "PROFILE", GSI1PK: "EMAIL#a@example.com" });
    const found = await table.queryGsi1("EMAIL#a@example.com");
    expect(found).toHaveLength(1);
  });
});
