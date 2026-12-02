import { InMemoryTable, makeUser } from "@zerverless/testing";
import { beforeEach, describe, expect, it } from "vitest";

import { UserRepository } from "../../src/repositories/user-repository.js";

describe("UserRepository", () => {
  let table: InMemoryTable;
  let users: UserRepository;

  beforeEach(() => {
    table = new InMemoryTable();
    users = new UserRepository(table);
  });

  it("round-trips a user through ensure and get", async () => {
    const user = makeUser({ id: "user_1", email: "a@example.com" });
    await users.ensure(user);
    expect(await users.get("user_1")).toEqual(user);
  });

  it("finds a user by email via the GSI1 lookup", async () => {
    const user = makeUser({ id: "user_1", email: "a@example.com" });
    await users.ensure(user);
    expect(await users.findByEmail("A@Example.com")).toEqual(user);
  });

  it("ensure() is idempotent — a second call for the same id does not throw", async () => {
    const user = makeUser({ id: "user_1", email: "a@example.com" });
    await users.ensure(user);
    await expect(users.ensure(user)).resolves.toBeUndefined();
  });

  it("returns undefined for a user that does not exist", async () => {
    expect(await users.get("missing")).toBeUndefined();
    expect(await users.findByEmail("missing@example.com")).toBeUndefined();
  });
});
