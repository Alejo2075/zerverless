import { App } from "aws-cdk-lib";
import { Match, Template } from "aws-cdk-lib/assertions";
import { describe, expect, it } from "vitest";

import { devConfig } from "../config/stage.js";
import { ApiStack } from "../src/stacks/api-stack.js";
import { ConnectionsServiceStack } from "../src/stacks/connections-service-stack.js";
import { DataStack } from "../src/stacks/data-stack.js";
import { EventsStack } from "../src/stacks/events-stack.js";
import { IdentityStack } from "../src/stacks/identity-stack.js";

function synthConnectionsServiceStack() {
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
  const stack = new ConnectionsServiceStack(app, "TestConnectionsServiceStack", {
    env,
    config: devConfig,
    table: dataStack.table,
    httpApi: apiStack.httpApi,
    authorizer: apiStack.authorizer,
    eventBus: eventsStack.eventBus,
    zerverlessAccountId: "123456789012",
  });
  return {
    template: Template.fromStack(stack),
    apiTemplate: Template.fromStack(apiStack),
  };
}

describe("ConnectionsServiceStack", () => {
  it("creates six application Lambdas, bundled for NODEJS_22_X with tracing active", () => {
    const { template } = synthConnectionsServiceStack();

    // 6 AWS-connection functions + 2 CDK-generated BucketDeployment custom-
    // resource Lambdas (the S3 sync handler and its log-retention helper) —
    // only the application functions get tracing/arm64/our bundling settings.
    template.resourceCountIs("AWS::Lambda::Function", 8);
    template.hasResourceProperties("AWS::Lambda::Function", {
      Runtime: "nodejs22.x",
      Architectures: ["arm64"],
      TracingConfig: { Mode: "Active" },
    });
  });

  it("gives every application function a bounded-retention log group", () => {
    const { template } = synthConnectionsServiceStack();

    template.hasResourceProperties("AWS::Logs::LogGroup", { RetentionInDays: 30 });
  });

  it("creates a combined error/throttle alarm only for the critical function (ValidateAwsConnection) — stays inside CloudWatch's free tier", () => {
    const { template } = synthConnectionsServiceStack();

    template.resourceCountIs("AWS::CloudWatch::Alarm", 1);
  });

  it("attaches every AWS-connection route behind the shared JWT authorizer", () => {
    const { apiTemplate } = synthConnectionsServiceStack();

    apiTemplate.resourceCountIs("AWS::ApiGatewayV2::Route", 6);
    apiTemplate.hasResourceProperties("AWS::ApiGatewayV2::Route", {
      RouteKey: "POST /workspaces/{workspaceId}/aws-connections",
      AuthorizationType: "JWT",
    });
    apiTemplate.hasResourceProperties("AWS::ApiGatewayV2::Route", {
      RouteKey: "POST /workspaces/{workspaceId}/aws-connections/{connectionId}/validate",
      AuthorizationType: "JWT",
    });
  });

  it("scopes every function's DynamoDB writes to services/connections' own entity-type prefix (ADR 007/010)", () => {
    const { template } = synthConnectionsServiceStack();

    template.hasResourceProperties("AWS::IAM::Policy", {
      PolicyDocument: {
        Statement: Match.arrayWith([
          Match.objectLike({
            Action: Match.arrayWith(["dynamodb:PutItem"]),
            Condition: {
              "ForAllValues:StringLike": {
                "dynamodb:LeadingKeys": ["WORKSPACE#*#AWSCONNECTION"],
              },
            },
          }),
        ]),
      },
    });
  });

  it("creates exactly one IAM role with a fixed, Zerverless-controlled name — the validation role", () => {
    const { template } = synthConnectionsServiceStack();

    // 5 default Lambda-generated roles (every function except validate) +
    // the one explicit validation role + 2 roles the BucketDeployment
    // construct creates for its own custom-resource Lambdas.
    template.resourceCountIs("AWS::IAM::Role", 8);
    template.hasResourceProperties("AWS::IAM::Role", {
      RoleName: "zerverless-validate-dev-conn",
    });
  });

  it("scopes the validation role's AssumeRole permission to exactly the two customer role names, in any account", () => {
    const { template } = synthConnectionsServiceStack();

    const policies = template.findResources("AWS::IAM::Policy");
    const validatePolicy = Object.entries(policies).find(([id]) =>
      id.startsWith("ValidateAwsConnectionRoleDefaultPolicy"),
    );
    expect(validatePolicy).toBeDefined();

    const statements = (
      validatePolicy?.[1].Properties as { PolicyDocument: { Statement: { Action?: unknown }[] } }
    ).PolicyDocument.Statement;
    const assumeRoleStatement = statements.find((s) => s.Action === "sts:AssumeRole") as
      { Resource: unknown[] } | undefined;
    expect(assumeRoleStatement?.Resource).toHaveLength(2);

    // The ARN halves are CDK tokens (Fn::Join on aws:Partition), so assert on
    // the literal role-name fragments rather than a full string match.
    const serialized = JSON.stringify(assumeRoleStatement);
    expect(serialized).toContain(":role/ZerverlessReadRole-*");
    expect(serialized).toContain(":role/ZerverlessDeploymentRole-*");
  });

  it("grants sts:AssumeRole to no other Lambda's role — the separation ADR 014 depends on", () => {
    const { template } = synthConnectionsServiceStack();

    const policies = template.findResources("AWS::IAM::Policy");
    const statementsWithAssumeRole = Object.values(policies).filter((policy) => {
      const statements = (
        policy.Properties as {
          PolicyDocument: { Statement: { Action?: string | string[] }[] };
        }
      ).PolicyDocument.Statement;
      return statements.some((statement) => {
        const actions = Array.isArray(statement.Action)
          ? statement.Action
          : [statement.Action].filter(Boolean);
        return actions.includes("sts:AssumeRole");
      });
    });

    // Exactly one policy grants sts:AssumeRole at all — attached to the
    // validation role only. No CRUD handler (create/list/get/update/delete)
    // ever touches a customer account directly.
    expect(statementsWithAssumeRole).toHaveLength(1);
  });

  it("creates no Secrets Manager secrets — GitHub App secrets were removed with the GitHub descope", () => {
    const { template } = synthConnectionsServiceStack();

    template.resourceCountIs("AWS::SecretsManager::Secret", 0);
  });

  describe("customer template bucket (ADR 014 Amendment 2)", () => {
    it("creates exactly one public bucket for the customer template, separate from any private site bucket", () => {
      const { template } = synthConnectionsServiceStack();

      template.resourceCountIs("AWS::S3::Bucket", 1);
      template.hasResourceProperties("AWS::S3::Bucket", {
        PublicAccessBlockConfiguration: {
          BlockPublicAcls: true,
          IgnorePublicAcls: true,
          BlockPublicPolicy: false,
          RestrictPublicBuckets: false,
        },
      });
    });

    it("grants public GetObject, since CloudFormation's quick-create console must fetch the template unauthenticated", () => {
      const { template } = synthConnectionsServiceStack();

      template.hasResourceProperties("AWS::S3::BucketPolicy", {
        PolicyDocument: {
          Statement: Match.arrayWith([
            Match.objectLike({
              Effect: "Allow",
              Principal: { AWS: "*" },
              Action: "s3:GetObject",
            }),
          ]),
        },
      });
    });

    it("computes TEMPLATE_BASE_URL as a direct S3 URL, never a CloudFront URL", () => {
      const { template } = synthConnectionsServiceStack();

      const functions = template.findResources("AWS::Lambda::Function");
      const createFn = Object.values(functions).find(
        (fn) =>
          (fn.Properties as { Environment?: { Variables?: Record<string, unknown> } }).Environment
            ?.Variables?.TEMPLATE_BASE_URL !== undefined,
      );
      const templateBaseUrl = (
        createFn?.Properties as { Environment: { Variables: { TEMPLATE_BASE_URL: unknown } } }
      ).Environment.Variables.TEMPLATE_BASE_URL;

      const serialized = JSON.stringify(templateBaseUrl);
      expect(serialized).toContain(".s3.");
      expect(serialized).not.toContain("cloudfront");
    });

    it("deploys the committed template files from customer-templates/published", () => {
      const { template } = synthConnectionsServiceStack();

      template.hasResourceProperties("Custom::CDKBucketDeployment", {
        DestinationBucketKeyPrefix: "templates",
      });
    });
  });
});
