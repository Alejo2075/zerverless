import type { SFNClient } from "@aws-sdk/client-sfn";
import type { ApplicationSpec, ChangePlan, GeneratedProject } from "@zerverless/domain";
import { InMemoryTable } from "@zerverless/testing";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createStartChangePlanFromGeneratedProjectHandler } from "../../src/handlers/start-change-plan-from-generated-project.js";
import { ChangePlanRepository } from "../../src/repositories/change-plan-repository.js";
import { GeneratedProjectReader } from "../../src/repositories/generated-project-reader.js";
import { MembershipReader } from "../../src/repositories/membership-reader.js";
import { makeAuthenticatedEvent } from "../helpers/event.js";
import { run } from "../helpers/run.js";

const spec: ApplicationSpec = {
  summary: "An order API",
  features: [],
  resources: [{ logicalName: "OrdersFn", service: "lambda", purpose: "handles orders" }],
  relationships: [],
  estimatedAwsCostImpact: "~$2/mo",
  estimatedUsage: "10 credits",
  openQuestions: [],
  ready: true,
};

describe("start-change-plan-from-generated-project handler", () => {
  let table: InMemoryTable;
  let sfnSend: ReturnType<typeof vi.fn>;
  const now = new Date().toISOString();

  beforeEach(async () => {
    table = new InMemoryTable();
    sfnSend = vi.fn().mockResolvedValue({});
    await table.put({
      PK: "WORKSPACE#ws_1#MEMBERSHIP",
      SK: "USER#user_1",
      workspaceId: "ws_1",
      userId: "user_1",
      role: "admin",
      invitedBy: null,
      joinedAt: now,
    });
  });

  function buildHandler() {
    return createStartChangePlanFromGeneratedProjectHandler({
      memberships: new MembershipReader(table),
      generatedProjects: new GeneratedProjectReader(table),
      changePlans: new ChangePlanRepository(table),
      sfn: { send: sfnSend } as unknown as SFNClient,
      validationWorkflowArn: "arn:aws:states:eu-west-1:111111111111:stateMachine:test-change-plan-validation",
    });
  }

  async function putProject(overrides: Partial<GeneratedProject> = {}): Promise<void> {
    const project: GeneratedProject = {
      id: "proj_gen_1",
      workspaceId: "ws_1",
      projectId: "proj_1",
      environmentName: "dev",
      generationSessionId: "gen_1",
      status: "ready",
      spec,
      files: [{ path: "lib/stack.ts", sizeBytes: 100 }],
      s3Bucket: "artifacts-bucket",
      s3Prefix: "proj_gen_1/",
      validation: { cdkSynthPassed: true, typeCheckPassed: true, testsPassed: true, messages: [] },
      createdAt: now,
      completedAt: now,
      ...overrides,
    };
    await table.put({ PK: "WORKSPACE#ws_1#GENERATEDPROJECT", SK: `GENPROJECT#${project.id}`, ...project });
  }

  it("creates a draft Change Plan, starts validation, and marks it validating", async () => {
    await putProject();
    const handler = buildHandler();
    const event = makeAuthenticatedEvent({
      userId: "user_1",
      email: "a@example.com",
      pathParameters: { workspaceId: "ws_1", generatedProjectId: "proj_gen_1" },
    });

    const response = await run(handler, event);

    expect(response.statusCode).toBe(202);
    const body = JSON.parse(response.body as string) as { changePlan: ChangePlan };
    expect(body.changePlan.status).toBe("validating");
    expect(body.changePlan.origin).toBe("generation");
    expect(body.changePlan.originId).toBe("proj_gen_1");
    expect(sfnSend).toHaveBeenCalledTimes(1);
  });

  it("rejects when the generated project isn't ready yet", async () => {
    await putProject({ status: "generating", s3Bucket: "", s3Prefix: "" });
    const handler = buildHandler();
    const event = makeAuthenticatedEvent({
      userId: "user_1",
      email: "a@example.com",
      pathParameters: { workspaceId: "ws_1", generatedProjectId: "proj_gen_1" },
    });

    const response = await run(handler, event);

    expect(response.statusCode).toBe(409);
    expect(sfnSend).not.toHaveBeenCalled();
  });
});
