import { App } from "aws-cdk-lib";
import { Match, Template } from "aws-cdk-lib/assertions";
import { describe, expect, it } from "vitest";

import { devConfig } from "../config/stage.js";
import { ApiStack } from "../src/stacks/api-stack.js";
import { DataStack } from "../src/stacks/data-stack.js";
import { DeploymentServiceStack } from "../src/stacks/deployment-service-stack.js";
import { EventsStack } from "../src/stacks/events-stack.js";
import { GenerationServiceStack } from "../src/stacks/generation-service-stack.js";
import { IdentityStack } from "../src/stacks/identity-stack.js";

let cached: { template: Template } | undefined;

function synthDeploymentServiceStack() {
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
  const generationStack = new GenerationServiceStack(app, "TestGenerationServiceStack", {
    env,
    config: devConfig,
    table: dataStack.table,
    httpApi: apiStack.httpApi,
    authorizer: apiStack.authorizer,
    eventBus: eventsStack.eventBus,
  });
  const stack = new DeploymentServiceStack(app, "TestDeploymentServiceStack", {
    env,
    config: devConfig,
    table: dataStack.table,
    httpApi: apiStack.httpApi,
    authorizer: apiStack.authorizer,
    eventBus: eventsStack.eventBus,
    artifactsBucket: generationStack.artifactsBucket,
  });
  cached = { template: Template.fromStack(stack) };
  return cached;
}

describe("DeploymentServiceStack", () => {
  it("creates two CodeBuild projects — validate (never assumes a customer role) and deploy — each with their own role", () => {
    const { template } = synthDeploymentServiceStack();

    template.resourceCountIs("AWS::CodeBuild::Project", 2);
    template.hasResourceProperties("AWS::CodeBuild::Project", {
      Name: `zerverless-deployment-validate-${devConfig.stage}`,
      Source: Match.objectLike({ BuildSpec: "buildspec-validate.yml" }),
    });
    template.hasResourceProperties("AWS::CodeBuild::Project", {
      Name: `zerverless-deployment-deploy-${devConfig.stage}`,
    });

    const policies = template.findResources("AWS::IAM::Policy");
    const validatePolicy = Object.values(policies).find((policy) =>
      JSON.stringify(policy).includes("DeploymentValidateRole"),
    );
    expect(JSON.stringify(validatePolicy ?? {})).not.toContain("sts:AssumeRole");
  });

  it("names the deploy role to match the customer template's trust policy prefix (ADR 014/027)", () => {
    const { template } = synthDeploymentServiceStack();

    template.hasResourceProperties("AWS::IAM::Role", {
      RoleName: `zerverless-deploy-${devConfig.stage}-deployment`,
    });
  });

  it("creates the ChangePlanValidationWorkflow state machine with the validate/store/mark-ready chain", () => {
    const { template } = synthDeploymentServiceStack();

    template.resourceCountIs("AWS::StepFunctions::StateMachine", 1);
    const definitionString = JSON.stringify(template.findResources("AWS::StepFunctions::StateMachine"));
    expect(definitionString).toContain("ValidateChangePlanBuildTask");
    expect(definitionString).toContain("MarkChangePlanReadyForReviewTask");
  });

  it("wires an EventBridge rule from services/insights' OptimizationCorrectionGenerated to the handoff handler (ADR 034)", () => {
    const { template } = synthDeploymentServiceStack();

    template.hasResourceProperties("AWS::Events::Rule", {
      EventPattern: Match.objectLike({
        source: ["zerverless.insights"],
        "detail-type": ["OptimizationCorrectionGenerated"],
      }),
    });
  });

  it("never grants HandleOptimizationCorrectionFunction (the Optimize handoff subscriber) codebuild:StartBuild — only ApproveChangePlanFunction's own policy may start a deploy build", () => {
    const { template } = synthDeploymentServiceStack();

    const policies = template.findResources("AWS::IAM::Policy");
    const handoffPolicyEntry = Object.entries(policies).find(([logicalId]) =>
      logicalId.startsWith("HandleOptimizationCorrectionFunctionServiceRoleDefaultPolicy"),
    );
    expect(handoffPolicyEntry).toBeDefined();
    expect(JSON.stringify(handoffPolicyEntry?.[1] ?? {})).not.toContain("codebuild:StartBuild");
  });

  it("closes deployments from the deploy project's CodeBuild state changes on the default bus", () => {
    const { template } = synthDeploymentServiceStack();

    template.hasResourceProperties("AWS::Events::Rule", {
      EventPattern: Match.objectLike({
        source: ["aws.codebuild"],
        "detail-type": ["CodeBuild Build State Change"],
        detail: Match.objectLike({ "project-name": ["zerverless-deployment-deploy-dev"] }),
      }),
      EventBusName: Match.absent(),
    });
  });

  it("lets only the approval and redeploy handlers start deploy builds", () => {
    const { template } = synthDeploymentServiceStack();

    const policies = template.findResources("AWS::IAM::Policy");
    const canStart = Object.entries(policies)
      .filter(([, policy]) => {
        const json = JSON.stringify(policy);
        return json.includes("codebuild:StartBuild") && json.includes("project/zerverless-deployment-deploy-dev");
      })
      .map(([logicalId]) => logicalId.replace(/ServiceRoleDefaultPolicy.*$/, ""));
    expect(canStart.sort()).toEqual(["ApproveChangePlanFunction", "RedeployChangePlanFunction"]);
  });
});
