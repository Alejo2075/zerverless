import { S3Client } from "@aws-sdk/client-s3";
import type { ApplicationSpec } from "@zerverless/domain";
import { InMemoryTable } from "@zerverless/testing";
import { unzipSync } from "fflate";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createDownloadGeneratedProjectHandler } from "../../src/handlers/download-generated-project.js";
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

const s3 = new S3Client({
  region: "us-east-1",
  credentials: { accessKeyId: "test", secretAccessKey: "test" },
});

describe("download-generated-project handler", () => {
  let table: InMemoryTable;
  let sendSpy: ReturnType<typeof vi.spyOn>;
  const now = new Date().toISOString();

  beforeEach(async () => {
    table = new InMemoryTable();
    sendSpy = vi.spyOn(s3, "send").mockImplementation(((command: { constructor: { name: string } }) => {
      if (command.constructor.name === "GetObjectCommand") {
        return Promise.resolve({ Body: { transformToString: () => Promise.resolve("console.log(1);") } });
      }
      return Promise.resolve({});
    }) as never);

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

  afterEach(() => {
    vi.restoreAllMocks();
  });

  function buildHandler() {
    return createDownloadGeneratedProjectHandler({
      memberships: new MembershipReader(table),
      generatedProjects: new GeneratedProjectRepository(table),
      s3,
    });
  }

  it("assembles a zip, caches it, and returns a presigned download URL", async () => {
    const handler = buildHandler();
    const event = makeAuthenticatedEvent({
      userId: "user_1",
      email: "a@example.com",
      pathParameters: { workspaceId: "ws_1", generatedProjectId: "proj_gen_1" },
    });

    const response = await run(handler, event);

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body as string) as { downloadUrl: string };
    expect(body.downloadUrl).toContain("_archive.zip");

    const project = await new GeneratedProjectRepository(table).get("ws_1", "proj_gen_1");
    expect(project?.zipS3Key).toBe("generated/ws_1/proj_gen_1/_archive.zip");
  });

  it("zips only safe paths, so a stored ../ entry can never escape on extraction", async () => {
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
      files: [
        { path: "bin/app.ts", sizeBytes: 10 },
        { path: "../../evil.sh", sizeBytes: 10 },
      ],
      s3Bucket: "bucket",
      s3Prefix: "generated/ws_1/proj_gen_1/",
      createdAt: now,
      completedAt: now,
    });

    await run(
      buildHandler(),
      makeAuthenticatedEvent({
        userId: "user_1",
        email: "a@example.com",
        pathParameters: { workspaceId: "ws_1", generatedProjectId: "proj_gen_1" },
      }),
    );

    type SentCommand = { constructor: { name: string }; input: { Body?: Uint8Array } };
    const calls = (sendSpy as unknown as { mock: { calls: Array<[SentCommand]> } }).mock.calls;
    const put = calls.map(([command]) => command).find((command) => command.constructor.name === "PutObjectCommand");
    const entries = Object.keys(unzipSync(put?.input.Body ?? new Uint8Array()));
    expect(entries).toEqual(["bin/app.ts"]);
  });

  it("reuses the cached zip on a second download without rebuilding it", async () => {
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
      zipS3Key: "generated/ws_1/proj_gen_1/_archive.zip",
      validation: { cdkSynthPassed: false, typeCheckPassed: true, testsPassed: true, messages: [] },
      createdAt: now,
      completedAt: now,
    });

    const handler = buildHandler();
    const event = makeAuthenticatedEvent({
      userId: "user_1",
      email: "a@example.com",
      pathParameters: { workspaceId: "ws_1", generatedProjectId: "proj_gen_1" },
    });

    const response = await run(handler, event);

    expect(response.statusCode).toBe(200);
    expect(sendSpy).not.toHaveBeenCalled();
  });
});
