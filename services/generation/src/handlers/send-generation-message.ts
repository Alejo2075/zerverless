import type { BedrockRuntimeClient } from "@aws-sdk/client-bedrock-runtime";
import { converseWithTool, createBedrockRuntimeClient, createDocumentClient, Table } from "@zerverless/aws";
import type { ConverseMessage, JsonSchemaValue } from "@zerverless/aws";
import { loadGenerationServiceEnv } from "@zerverless/config";
import { sendGenerationMessageRequestSchema } from "@zerverless/contracts";
import type { ApplicationSpec, ChatMessage } from "@zerverless/domain";
import { jsonResponse, NotFoundError, withErrorHandling } from "@zerverless/http";
import { createTelemetry } from "@zerverless/observability";
import type { APIGatewayProxyEventV2WithJWTAuthorizer } from "aws-lambda";

import { requirePathParameter, requireWorkspaceContext } from "../http/context.js";
import { GenerationSessionRepository } from "../repositories/generation-session-repository.js";
import { MembershipReader } from "../repositories/membership-reader.js";

/**
 * Restricted to exactly the AWS services `services/discovery` already
 * supports, for consistency across the product (ADR 021). The model is
 * instructed to reject or redesign anything outside this list.
 */
const SUPPORTED_SERVICES = [
  "lambda",
  "api-gateway",
  "dynamodb",
  "sqs",
  "eventbridge",
  "s3",
  "step-functions",
  "sns",
  "cloudwatch",
  "cognito",
] as const;

const SYSTEM_PROMPT = `You are Zerverless's serverless-architecture assistant. You help a user design an AWS serverless application through conversation, then propose a structured design.

Constraints:
- Generated infrastructure is AWS CDK in TypeScript only. Generated application code is AWS Lambda in TypeScript only.
- You may only propose resources of these kinds: ${SUPPORTED_SERVICES.join(", ")}.
- If the user asks for something outside these constraints (a different language, a different IaC tool, a non-serverless resource like EC2 or a self-managed database), do not propose it — explain briefly why, and suggest the closest supported alternative.

On every turn, once you have enough information to describe at least a partial design, call the "propose_application_spec" tool with your best current understanding — even if incomplete. Update it again on later turns as the conversation clarifies things. Set "openQuestions" to whatever you still need to know, and "ready" to true only once "openQuestions" is empty and the design is concrete enough to generate.`;

const APPLICATION_SPEC_TOOL_SCHEMA: { [key: string]: JsonSchemaValue } = {
  type: "object",
  properties: {
    summary: { type: "string" },
    features: {
      type: "array",
      items: {
        type: "object",
        properties: { name: { type: "string" }, description: { type: "string" } },
        required: ["name", "description"],
      },
    },
    resources: {
      type: "array",
      items: {
        type: "object",
        properties: {
          logicalName: { type: "string" },
          service: { type: "string", enum: [...SUPPORTED_SERVICES] },
          purpose: { type: "string" },
        },
        required: ["logicalName", "service", "purpose"],
      },
    },
    relationships: {
      type: "array",
      items: {
        type: "object",
        properties: {
          from: { type: "string" },
          to: { type: "string" },
          kind: { type: "string", enum: ["invokes", "triggers", "reads", "writes", "routes-to"] },
        },
        required: ["from", "to", "kind"],
      },
    },
    estimatedAwsCostImpact: { type: "string" },
    estimatedUsage: { type: "string" },
    openQuestions: { type: "array", items: { type: "string" } },
    ready: { type: "boolean" },
  },
  required: [
    "summary",
    "features",
    "resources",
    "relationships",
    "estimatedAwsCostImpact",
    "estimatedUsage",
    "openQuestions",
    "ready",
  ],
};

interface Deps {
  memberships: MembershipReader;
  sessions: GenerationSessionRepository;
  bedrock: BedrockRuntimeClient;
  modelId: string;
}

export function createSendGenerationMessageHandler(deps: Deps) {
  return async (event: APIGatewayProxyEventV2WithJWTAuthorizer) => {
    const caller = await requireWorkspaceContext(event, deps.memberships, "member");
    const sessionId = requirePathParameter(event, "sessionId");
    const body = sendGenerationMessageRequestSchema.parse(JSON.parse(event.body ?? "{}"));

    const session = await deps.sessions.get(caller.workspaceId, sessionId);
    if (!session) {
      throw new NotFoundError(`Generation session "${sessionId}" was not found.`);
    }

    const now = new Date().toISOString();
    const userMessage: ChatMessage = {
      id: `msg_${Date.now()}_u`,
      role: "user",
      content: body.content,
      createdAt: now,
    };

    const history: ConverseMessage[] = [...session.messages, userMessage].map((message) => ({
      role: message.role,
      content: message.content,
    }));

    const result = await converseWithTool<ApplicationSpec>(deps.bedrock, {
      modelId: deps.modelId,
      systemPrompt: SYSTEM_PROMPT,
      history,
      toolName: "propose_application_spec",
      toolDescription: "Records the current best understanding of the application's design.",
      toolInputSchema: APPLICATION_SPEC_TOOL_SCHEMA,
    });

    const assistantMessage: ChatMessage = {
      id: `msg_${Date.now()}_a`,
      role: "assistant",
      content: result.replyText,
      createdAt: new Date().toISOString(),
    };

    session.messages = [...session.messages, userMessage, assistantMessage];
    if (result.structured) {
      session.currentSpec = result.structured;
      session.status = result.structured.ready ? "spec-ready" : "chatting";
    }
    session.updatedAt = new Date().toISOString();
    await deps.sessions.save(session);

    return jsonResponse(200, { session });
  };
}

const env = loadGenerationServiceEnv();
const { logger } = createTelemetry("generation-send-generation-message");
const table = new Table(createDocumentClient(), env.TABLE_NAME, env.GSI1_NAME);

export const handler = withErrorHandling(
  "services/generation",
  logger,
  createSendGenerationMessageHandler({
    memberships: new MembershipReader(table),
    sessions: new GenerationSessionRepository(table),
    bedrock: createBedrockRuntimeClient(process.env.AWS_REGION ?? "us-east-1"),
    modelId: env.BEDROCK_PLANNING_MODEL_ID,
  }),
);
