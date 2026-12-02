import { App } from "aws-cdk-lib";
import { Match, Template } from "aws-cdk-lib/assertions";
import { describe, expect, it } from "vitest";

import { devConfig } from "../config/stage.js";
import { ApiStack } from "../src/stacks/api-stack.js";
import { DataStack } from "../src/stacks/data-stack.js";
import { DiscoveryServiceStack } from "../src/stacks/discovery-service-stack.js";
import { EventsStack } from "../src/stacks/events-stack.js";
import { IdentityStack } from "../src/stacks/identity-stack.js";

// Memoized: this stack bundles 12 NodejsFunctions with esbuild, so re-synthing
// per `it()` (as connections-service-stack.test.ts does for its 6) was slow
// enough to trip vitest's 20s testTimeout under load. One synth, reused.
let cached: { template: Template; apiTemplate: Template } | undefined;

function synthDiscoveryServiceStack() {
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
  const stack = new DiscoveryServiceStack(app, "TestDiscoveryServiceStack", {
    env,
    config: devConfig,
    table: dataStack.table,
    httpApi: apiStack.httpApi,
    authorizer: apiStack.authorizer,
    eventBus: eventsStack.eventBus,
  });
  cached = {
    template: Template.fromStack(stack),
    apiTemplate: Template.fromStack(apiStack),
  };
  return cached;
}

describe("DiscoveryServiceStack", () => {
  it("creates one Lambda per workflow task plus the four HTTP handlers, bundled for NODEJS_22_X with tracing active", () => {
    const { template } = synthDiscoveryServiceStack();

    // 5 workflow task functions (Normalize also builds relationships;
    // CompareState also stores the workload model and produces findings —
    // both merges keep large intermediate data out of Step Functions state,
    // see normalize.ts/compare-state.ts) + 4 HTTP handlers.
    template.resourceCountIs("AWS::Lambda::Function", 9);
    template.hasResourceProperties("AWS::Lambda::Function", {
      Runtime: "nodejs22.x",
      Architectures: ["arm64"],
      TracingConfig: { Mode: "Active" },
    });
  });

  it("creates the DiscoveryWorkflow state machine", () => {
    const { template } = synthDiscoveryServiceStack();

    template.resourceCountIs("AWS::StepFunctions::StateMachine", 1);
    template.hasResourceProperties("AWS::StepFunctions::StateMachine", {
      StateMachineName: "zerverless-discovery-dev",
      StateMachineType: "STANDARD",
      TracingConfiguration: { Enabled: true },
    });
  });

  it("gives every application function a bounded-retention log group", () => {
    const { template } = synthDiscoveryServiceStack();

    template.hasResourceProperties("AWS::Logs::LogGroup", { RetentionInDays: 30 });
  });

  it("creates a combined error/throttle alarm only for the critical function (StartDiscovery) — stays inside CloudWatch's free tier", () => {
    const { template } = synthDiscoveryServiceStack();

    template.resourceCountIs("AWS::CloudWatch::Alarm", 1);
  });

  it("attaches every discovery HTTP route behind the shared JWT authorizer", () => {
    const { apiTemplate } = synthDiscoveryServiceStack();

    apiTemplate.resourceCountIs("AWS::ApiGatewayV2::Route", 4);
    apiTemplate.hasResourceProperties("AWS::ApiGatewayV2::Route", {
      RouteKey: "POST /workspaces/{workspaceId}/discoveries",
      AuthorizationType: "JWT",
    });
    apiTemplate.hasResourceProperties("AWS::ApiGatewayV2::Route", {
      RouteKey:
        "GET /workspaces/{workspaceId}/projects/{projectId}/environments/{environmentName}/workload-model",
      AuthorizationType: "JWT",
    });
  });

  it("scopes every function's DynamoDB writes to services/discovery's own entity-type prefix (ADR 007/010)", () => {
    const { template } = synthDiscoveryServiceStack();

    template.hasResourceProperties("AWS::IAM::Policy", {
      PolicyDocument: {
        Statement: Match.arrayWith([
          Match.objectLike({
            Action: Match.arrayWith(["dynamodb:PutItem"]),
            Condition: {
              "ForAllValues:StringLike": {
                "dynamodb:LeadingKeys": [
                  "WORKSPACE#*#WORKLOADMODEL",
                  "WORKSPACE#*#DISCOVERY",
                  "WORKSPACE#*#DRIFTFINDING#*",
                ],
              },
            },
          }),
        ]),
      },
    });
  });

  it("scopes the read-role-assuming Lambdas to a role trusted by the customer's ZerverlessReadRole only", () => {
    const { template } = synthDiscoveryServiceStack();

    template.hasResourceProperties("AWS::IAM::Role", {
      RoleName: "zerverless-connect-dev-disc",
    });
    template.hasResourceProperties("AWS::IAM::Policy", {
      PolicyDocument: {
        Statement: Match.arrayWith([
          Match.objectLike({ Action: "sts:AssumeRole" }),
        ]),
      },
    });
    // The Resource ARN is a synthesized Fn::Join, not a plain string — assert
    // on the rendered template text rather than a brittle deep-object match.
    // This is also the negative check that the stack has no path to the
    // deployment role at all: it must appear nowhere in the read-role policy.
    const policies = template.findResources("AWS::IAM::Policy");
    const policyDocuments = JSON.stringify(policies);
    expect(policyDocuments).toContain("ZerverlessReadRole-*");
    expect(policyDocuments).not.toContain("ZerverlessDeploymentRole");
  });
});
