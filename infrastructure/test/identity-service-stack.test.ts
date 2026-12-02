import { App } from "aws-cdk-lib";
import { Match, Template } from "aws-cdk-lib/assertions";
import { describe, expect, it } from "vitest";

import { buildStageConfig, devConfig, type StageConfig } from "../config/stage.js";
import { ApiStack } from "../src/stacks/api-stack.js";
import { DataStack } from "../src/stacks/data-stack.js";
import { EventsStack } from "../src/stacks/events-stack.js";
import { IdentityServiceStack } from "../src/stacks/identity-service-stack.js";
import { IdentityStack } from "../src/stacks/identity-stack.js";

function synthIdentityServiceStack(config: StageConfig = devConfig) {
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
  const stack = new IdentityServiceStack(app, "TestIdentityServiceStack", {
    env,
    config,
    table: dataStack.table,
    userPool: identityStack.userPool,
    userPoolClient: identityStack.userPoolClient,
    httpApi: apiStack.httpApi,
    authorizer: apiStack.authorizer,
    eventBus: eventsStack.eventBus,
    platformUrl: "https://app.test.example.com",
  });
  return {
    template: Template.fromStack(stack),
    // addRoutes() attaches HttpRoute constructs under the HttpApi's own
    // scope (ApiStack), not the calling stack — routes only ever show up
    // there, never in IdentityServiceStack's own template.
    apiTemplate: Template.fromStack(apiStack),
  };
}

describe("IdentityServiceStack", () => {
  it("creates all fifteen workspace/project/member/invitation Lambdas, bundled for NODEJS_22_X with tracing active", () => {
    const { template } = synthIdentityServiceStack();

    template.resourceCountIs("AWS::Lambda::Function", 15);
    template.hasResourceProperties("AWS::Lambda::Function", {
      Runtime: "nodejs22.x",
      Architectures: ["arm64"],
      TracingConfig: { Mode: "Active" },
    });
  });

  it("gives every function a bounded-retention log group — no unbounded CDK-managed default", () => {
    const { template } = synthIdentityServiceStack();

    template.resourceCountIs("AWS::Logs::LogGroup", 15);
    template.hasResourceProperties("AWS::Logs::LogGroup", { RetentionInDays: 30 });
  });

  it("creates a combined error/throttle alarm only for critical functions (CreateWorkspace, AssignEnvironmentAccount) — stays inside CloudWatch's free tier", () => {
    const { template } = synthIdentityServiceStack();

    template.resourceCountIs("AWS::CloudWatch::Alarm", 2);
    template.hasResourceProperties("AWS::CloudWatch::Alarm", {
      Threshold: 1,
      Metrics: Match.arrayWith([Match.objectLike({ Expression: "errors + throttles" })]),
    });
  });

  it("attaches all fifteen routes behind the shared JWT authorizer", () => {
    const { apiTemplate } = synthIdentityServiceStack();

    apiTemplate.resourceCountIs("AWS::ApiGatewayV2::Route", 15);
    apiTemplate.hasResourceProperties("AWS::ApiGatewayV2::Route", {
      RouteKey: "POST /workspaces",
      AuthorizationType: "JWT",
    });
    apiTemplate.hasResourceProperties("AWS::ApiGatewayV2::Route", {
      RouteKey: "PATCH /workspaces/{workspaceId}",
      AuthorizationType: "JWT",
    });
    apiTemplate.hasResourceProperties("AWS::ApiGatewayV2::Route", {
      RouteKey: "DELETE /workspaces/{workspaceId}",
      AuthorizationType: "JWT",
    });
    apiTemplate.hasResourceProperties("AWS::ApiGatewayV2::Route", {
      RouteKey: "GET /workspaces/{workspaceId}/projects/{projectId}",
      AuthorizationType: "JWT",
    });
    apiTemplate.hasResourceProperties("AWS::ApiGatewayV2::Route", {
      RouteKey:
        "PUT /workspaces/{workspaceId}/projects/{projectId}/environments/{environmentName}/aws-account",
      AuthorizationType: "JWT",
    });
    apiTemplate.hasResourceProperties("AWS::ApiGatewayV2::Route", {
      RouteKey: "POST /workspaces/{workspaceId}/invitations",
      AuthorizationType: "JWT",
    });
    apiTemplate.hasResourceProperties("AWS::ApiGatewayV2::Route", {
      RouteKey: "POST /workspaces/{workspaceId}/invitations/{invitationId}/accept",
      AuthorizationType: "JWT",
    });
    apiTemplate.hasResourceProperties("AWS::ApiGatewayV2::Route", {
      RouteKey: "DELETE /workspaces/{workspaceId}/members/{userId}",
      AuthorizationType: "JWT",
    });
  });

  it("scopes every function's DynamoDB writes to services/identity's own entity-type prefixes (ADR 007/010), now including invitations", () => {
    const { template } = synthIdentityServiceStack();

    template.hasResourceProperties("AWS::IAM::Policy", {
      PolicyDocument: {
        Statement: Match.arrayWith([
          Match.objectLike({
            Action: Match.arrayWith(["dynamodb:PutItem", "dynamodb:UpdateItem", "dynamodb:DeleteItem"]),
            Condition: {
              "ForAllValues:StringLike": {
                "dynamodb:LeadingKeys": [
                  "USER#*",
                  "WORKSPACE#*#METADATA",
                  "WORKSPACE#*#MEMBERSHIP",
                  "WORKSPACE#*#PROJECT",
                  "WORKSPACE#*#ENVIRONMENT",
                  "WORKSPACE#*#INVITATION",
                ],
              },
            },
          }),
        ]),
      },
    });
  });

  function sesStatementsOf(template: Template) {
    const policies = template.findResources("AWS::IAM::Policy");
    const entry = Object.entries(policies).find(([logicalId]) =>
      logicalId.startsWith("CreateInvitationFunctionServiceRoleDefaultPolicy"),
    );
    expect(entry).toBeDefined();
    const statements = (
      entry?.[1] as { Properties: { PolicyDocument: { Statement: { Action: string | string[]; Resource: unknown }[] } } }
    ).Properties.PolicyDocument.Statement;
    return statements.filter((s) =>
      Array.isArray(s.Action) ? s.Action.includes("ses:SendEmail") : s.Action === "ses:SendEmail",
    );
  }

  it("sends no invitation email and creates no SES identity when config.email is unset", () => {
    const { template } = synthIdentityServiceStack();

    template.resourceCountIs("AWS::SES::EmailIdentity", 0);
    expect(sesStatementsOf(template)).toHaveLength(0);
  });

  it("verifies the configured sender address and grants send on that identity only", () => {
    const config = buildStageConfig("dev", {
      account: "123456789012",
      email: { fromAddress: "no-reply@example.com" },
    });
    const { template } = synthIdentityServiceStack(config);

    template.hasResourceProperties("AWS::SES::EmailIdentity", { EmailIdentity: "no-reply@example.com" });
    const [statement] = sesStatementsOf(template);
    expect(statement).toBeDefined();
    expect(statement?.Resource).not.toBe("*");
  });

  it("only grants send permission for an identity verified outside this app", () => {
    const config = buildStageConfig("dev", {
      account: "123456789012",
      email: { fromAddress: "no-reply@example.com", identity: "existing" },
    });
    const { template } = synthIdentityServiceStack(config);

    template.resourceCountIs("AWS::SES::EmailIdentity", 0);
    const [statement] = sesStatementsOf(template);
    expect(JSON.stringify(statement?.Resource)).toContain("identity/example.com");
  });

  it("only grants CreateWorkspaceFunction permission to publish events", () => {
    const { template } = synthIdentityServiceStack();

    template.resourceCountIs("AWS::Events::EventBus", 0); // imported, not declared here
    const policies = template.findResources("AWS::IAM::Policy") as Record<
      string,
      { Properties: { PolicyDocument: { Statement: unknown[] } } }
    >;
    const putEventsGrants = Object.values(policies).filter((policy) =>
      JSON.stringify(policy.Properties.PolicyDocument.Statement).includes("events:PutEvents"),
    );
    expect(putEventsGrants).toHaveLength(1);
  });
});
