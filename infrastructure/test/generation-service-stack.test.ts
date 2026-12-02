import { App } from "aws-cdk-lib";
import { Match, Template } from "aws-cdk-lib/assertions";
import { describe, expect, it } from "vitest";

import { devConfig } from "../config/stage.js";
import { ApiStack } from "../src/stacks/api-stack.js";
import { DataStack } from "../src/stacks/data-stack.js";
import { EventsStack } from "../src/stacks/events-stack.js";
import { GenerationServiceStack } from "../src/stacks/generation-service-stack.js";
import { IdentityStack } from "../src/stacks/identity-stack.js";

// Memoized — same reasoning as discovery-service-stack.test.ts: this stack
// bundles many NodejsFunctions with esbuild, so one synth is reused.
let cached: { template: Template } | undefined;

function synthGenerationServiceStack() {
  if (cached) return cached;
  const app = new App();
  const env = { account: "123456789012", region: "us-east-1" };
  const dataStack = new DataStack(app, "TestDataStack", { env, config: devConfig });
  const identityStack = new IdentityStack(app, "TestIdentityStack", {
    platformUrl: "https://app.test.example.com",
    env,
    config: devConfig,
    table: dataStack.table,
  });
  const apiStack = new ApiStack(app, "TestApiStack", {
    platformUrl: "https://app.test.example.com",
    env,
    config: devConfig,
    userPool: identityStack.userPool,
    userPoolClient: identityStack.userPoolClient,
  });
  const eventsStack = new EventsStack(app, "TestEventsStack", { env, config: devConfig });
  const stack = new GenerationServiceStack(app, "TestGenerationServiceStack", {
    env,
    config: devConfig,
    table: dataStack.table,
    httpApi: apiStack.httpApi,
    authorizer: apiStack.authorizer,
    eventBus: eventsStack.eventBus,
  });
  cached = { template: Template.fromStack(stack) };
  return cached;
}

describe("GenerationServiceStack", () => {
  it("grants the planning model to PlanProjectFilesFunction and SendGenerationMessageFunction, the codegen model to GenerateFileContentFunction (ADR 021/025)", () => {
    const { template } = synthGenerationServiceStack();
    const policies = template.findResources("AWS::IAM::Policy");

    function policyFor(namePrefix: string): string {
      const [, policy] =
        Object.entries(policies).find(([logicalId]) => logicalId.startsWith(namePrefix)) ?? [];
      return JSON.stringify(policy ?? {});
    }

    expect(policyFor("PlanProjectFilesFunctionServiceRoleDefaultPolicy")).toContain(
      `inference-profile/${devConfig.bedrockPlanningModelId}`,
    );
    expect(policyFor("SendGenerationMessageFunctionServiceRoleDefaultPolicy")).toContain(
      `inference-profile/${devConfig.bedrockPlanningModelId}`,
    );
    expect(policyFor("GenerateFileContentFunctionServiceRoleDefaultPolicy")).toContain(
      `inference-profile/${devConfig.bedrockCodegenModelId}`,
    );
  });

  it("creates the GenerationWorkflow state machine with a Map state over the planned files", () => {
    const { template } = synthGenerationServiceStack();

    template.resourceCountIs("AWS::StepFunctions::StateMachine", 1);
    const definitionString = JSON.stringify(
      template.findResources("AWS::StepFunctions::StateMachine"),
    );
    expect(definitionString).toContain("GenerateFileContents");
    expect(definitionString).toContain("$.plannedFiles");
  });

  it("creates exactly one CodeBuild project — validate only, never assumes a customer's deploy role (ADR 027 moved deploy to services/deployment)", () => {
    const { template } = synthGenerationServiceStack();

    template.resourceCountIs("AWS::CodeBuild::Project", 1);
    template.hasResourceProperties("AWS::CodeBuild::Project", {
      Name: `zerverless-generation-validate-${devConfig.stage}`,
      Source: Match.objectLike({ BuildSpec: "buildspec-validate.yml" }),
    });

    const policies = template.findResources("AWS::IAM::Policy");
    const validatePolicy = Object.values(policies).find((policy) =>
      JSON.stringify(policy).includes("GenerationValidateRole"),
    );
    expect(JSON.stringify(validatePolicy ?? {})).not.toContain("sts:AssumeRole");
  });

  it("creates PlanProjectFilesFunction and GenerateFileContentFunction, not the superseded GenerateProjectFilesFunction (ADR 025)", () => {
    const { template } = synthGenerationServiceStack();

    const logicalIds = Object.keys(template.findResources("AWS::Lambda::Function"));
    expect(logicalIds.some((id) => id.startsWith("PlanProjectFilesFunction"))).toBe(true);
    expect(logicalIds.some((id) => id.startsWith("GenerateFileContentFunction"))).toBe(true);
    expect(logicalIds.some((id) => id.startsWith("GenerateProjectFilesFunction"))).toBe(false);
  });
});
