import { App } from "aws-cdk-lib";
import { Match, Template } from "aws-cdk-lib/assertions";
import { describe, expect, it } from "vitest";

import { devConfig } from "../config/stage.js";
import { ApiStack } from "../src/stacks/api-stack.js";
import { DataStack } from "../src/stacks/data-stack.js";
import { EventsStack } from "../src/stacks/events-stack.js";
import { IdentityStack } from "../src/stacks/identity-stack.js";
import { InsightsServiceStack } from "../src/stacks/insights-service-stack.js";

let cached: { template: Template } | undefined;

function synthInsightsServiceStack() {
  if (cached) return cached;
  const app = new App();
  const env = { account: "123456789012", region: "us-east-1" };
  const dataStack = new DataStack(app, "TestDataStack", { env, config: devConfig });
  const identityStack = new IdentityStack(app, "TestIdentityStack", { platformUrl: "https://app.test.example.com",
    env,
    config: devConfig,
    table: dataStack.table,
  });
  const apiStack = new ApiStack(app, "TestApiStack", { platformUrl: "https://app.test.example.com",
    env,
    config: devConfig,
    userPool: identityStack.userPool,
    userPoolClient: identityStack.userPoolClient,
  });
  const eventsStack = new EventsStack(app, "TestEventsStack", { env, config: devConfig });
  const stack = new InsightsServiceStack(app, "TestInsightsServiceStack", {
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

describe("InsightsServiceStack", () => {
  it("never grants any Lambda role in this stack sts:AssumeRole on ZerverlessDeploymentRole or codebuild:StartBuild (the Unifying Principle, structurally enforced)", () => {
    const { template } = synthInsightsServiceStack();

    const policies = template.findResources("AWS::IAM::Policy");
    const wholeTemplateJson = JSON.stringify(policies);
    expect(wholeTemplateJson).not.toContain("ZerverlessDeploymentRole");
    expect(wholeTemplateJson).not.toContain("codebuild:StartBuild");
  });

  it("only InsightsAssumeReadRoleRole may assume a customer role, and only ZerverlessReadRole-*", () => {
    const { template } = synthInsightsServiceStack();

    const policies = template.findResources("AWS::IAM::Policy");
    const assumeRolePolicies = Object.entries(policies).filter(([, policy]) =>
      JSON.stringify(policy).includes("sts:AssumeRole"),
    );
    expect(assumeRolePolicies).toHaveLength(1);
    const [, policy] = assumeRolePolicies[0] ?? [];
    expect(JSON.stringify(policy)).toContain("ZerverlessReadRole-*");
  });

  it("creates the InvestigationWorkflow state machine with the collect/analyze/produce chain", () => {
    const { template } = synthInsightsServiceStack();

    template.resourceCountIs("AWS::StepFunctions::StateMachine", 1);
    const definitionString = JSON.stringify(template.findResources("AWS::StepFunctions::StateMachine"));
    expect(definitionString).toContain("CollectTelemetryTask");
    expect(definitionString).toContain("AnalyzeWithBedrockTask");
    expect(definitionString).toContain("ProduceFindingsTask");
  });

  it("schedules PollMonitoringConfigsFunction on a fixed-rate EventBridge Rule", () => {
    const { template } = synthInsightsServiceStack();

    template.hasResourceProperties("AWS::Events::Rule", {
      ScheduleExpression: "rate(15 minutes)",
    });
  });

  it("grants GenerateCorrectionFunction the codegen model, not the analysis model", () => {
    const { template } = synthInsightsServiceStack();

    const policies = template.findResources("AWS::IAM::Policy");
    const entry = Object.entries(policies).find(([logicalId]) =>
      logicalId.startsWith("GenerateCorrectionFunctionServiceRoleDefaultPolicy"),
    );
    expect(entry).toBeDefined();
    expect(JSON.stringify(entry?.[1])).toContain(devConfig.bedrockCodegenModelId);
  });

  it("creates exactly one S3 bucket (evidence) with a short lifecycle expiration", () => {
    const { template } = synthInsightsServiceStack();

    template.resourceCountIs("AWS::S3::Bucket", 1);
    template.hasResourceProperties("AWS::S3::Bucket", {
      LifecycleConfiguration: Match.objectLike({
        Rules: Match.arrayWith([Match.objectLike({ ExpirationInDays: 7 })]),
      }),
    });
  });
});
