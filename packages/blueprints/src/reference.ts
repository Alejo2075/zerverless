import type { ApplicationSpec } from "@zerverless/domain";

import { renderCdkApp } from "./templates/cdk-app.js";
import { renderCdkStack } from "./templates/cdk-stack.js";
import { renderLambdaHandler } from "./templates/lambda-handler.js";
import { renderLambdaTest } from "./templates/lambda-test.js";
import { renderReadme } from "./templates/readme.js";

export interface ReferenceSnippet {
  title: string;
  content: string;
}

/**
 * A small, representative spec — not real generation input. Only used to
 * drive the template functions below into producing example output.
 */
const SAMPLE_SPEC: ApplicationSpec = {
  summary: "An API that stores orders in a table",
  features: [{ name: "Create order", description: "Stores a new order." }],
  resources: [
    { logicalName: "OrdersTable", service: "dynamodb", purpose: "Stores order records." },
    { logicalName: "CreateOrder", service: "lambda", purpose: "Handles order creation requests." },
    { logicalName: "OrdersApi", service: "api-gateway", purpose: "Exposes the orders API." },
  ],
  relationships: [{ from: "CreateOrder", to: "OrdersTable", kind: "writes" }],
  estimatedAwsCostImpact: "Under $5/month at low volume.",
  estimatedUsage: "A few cents of Bedrock usage per generation.",
  openQuestions: [],
  ready: true,
};

/**
 * Renders representative output from the (no longer directly used, ADR 025)
 * template functions, for embedding as few-shot context in AI code-generation
 * prompts — conventions and shape to follow, not literal output the model
 * should copy. Pure: no AWS/Bedrock imports, no I/O.
 */
export function buildReferenceSnippets(): ReferenceSnippet[] {
  const lambdaResource = SAMPLE_SPEC.resources.find((resource) => resource.service === "lambda")!;

  return [
    { title: "CDK app entry point (bin/app.ts)", content: renderCdkApp() },
    { title: "CDK stack (src/stacks/app-stack.ts)", content: renderCdkStack(SAMPLE_SPEC) },
    { title: "Lambda handler skeleton", content: renderLambdaHandler(lambdaResource) },
    { title: "Lambda handler test", content: renderLambdaTest(lambdaResource) },
    { title: "README", content: renderReadme(SAMPLE_SPEC) },
  ];
}
