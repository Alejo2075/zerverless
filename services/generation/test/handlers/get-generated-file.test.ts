import { S3Client } from "@aws-sdk/client-s3";
import type { ApplicationSpec } from "@zerverless/domain";
import { InMemoryTable } from "@zerverless/testing";
import { beforeEach, describe, expect, it } from "vitest";

import { createGetGeneratedFileHandler } from "../../src/handlers/get-generated-file.js";
import { GeneratedProjectRepository } from "../../src/repositories/generated-project-repository.js";
import { MembershipReader } from "../../src/repositories/membership-reader.js";
import { makeAuthenticatedEvent } from "../helpers/event.js";
import { run } from "../helpers/run.js";

const spec: ApplicationSpec = {
  summary: "test",
  features: [],
  resources: [],
  relationships: [],
  estimatedAwsCostImpact: "",
  estimatedUsage: "",
  openQuestions: [],
  ready: true,
};

// getSignedUrl only signs locally — it never calls .send() — so a real client
// with fixed dummy credentials is enough, no network mocking required.
const s3 = new S3Client({
  region: "us-east-1",
  credentials: { accessKeyId: "test", secretAccessKey: "test" },
});

describe("get-generated-file handler", () => {
  let table: InMemoryTable;
  const now = new Date().toISOString();

  beforeEach(async () => {
    table = new InMemoryTable();

    await table.put({
      PK: "WORKSPACE#ws_1#MEMBERSHIP",
      SK: "USER#user_1",
      workspaceId: "ws_1",
      userId: "user_1",
      role: "admin",
      invitedBy: null,
      joinedAt: now,
    });
    await table.put({
      PK: "WORKSPACE#ws_1#GENERATEDPROJECT",
      SK: "GENPROJECT#proj_gen_1",
      id: "proj_gen_1",
      workspaceId: "ws_1",
      projectId: "proj_1",
      environmentName: "dev",
      generationSessionId: "gen_1",
      status: "ready",
      spec,
      files: [{ path: "bin/app.ts", sizeBytes: 10 }],
      s3Bucket: "bucket",
      s3Prefix: "generated/ws_1/proj_gen_1/",
      validation: { cdkSynthPassed: false, typeCheckPassed: true, testsPassed: true, messages: [] },
      createdAt: now,
      completedAt: now,
    });
  });

  function buildHandler() {
    return createGetGeneratedFileHandler({
      memberships: new MembershipReader(table),
      generatedProjects: new GeneratedProjectRepository(table),
      s3,
    });
  }

  it("returns a presigned download URL for a file in the manifest", async () => {
    const handler = buildHandler();
    const event = makeAuthenticatedEvent({
      userId: "user_1",
      email: "a@example.com",
      pathParameters: { workspaceId: "ws_1", generatedProjectId: "proj_gen_1" },
    });
    (event as { queryStringParameters?: Record<string, string> }).queryStringParameters = {
      path: "bin/app.ts",
    };

    const response = await run(handler, event);

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body as string) as { downloadUrl: string };
    expect(body.downloadUrl).toContain("bin/app.ts");
  });

  it("404s for a path not in the manifest", async () => {
    const handler = buildHandler();
    const event = makeAuthenticatedEvent({
      userId: "user_1",
      email: "a@example.com",
      pathParameters: { workspaceId: "ws_1", generatedProjectId: "proj_gen_1" },
    });
    (event as { queryStringParameters?: Record<string, string> }).queryStringParameters = {
      path: "not-real.ts",
    };

    const response = await run(handler, event);

    expect(response.statusCode).toBe(404);
  });

  it("400s when the path query parameter is missing", async () => {
    const handler = buildHandler();
    const event = makeAuthenticatedEvent({
      userId: "user_1",
      email: "a@example.com",
      pathParameters: { workspaceId: "ws_1", generatedProjectId: "proj_gen_1" },
    });

    const response = await run(handler, event);

    expect(response.statusCode).toBe(400);
  });
});
