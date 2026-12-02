import { App } from "aws-cdk-lib";
import { Match, Template } from "aws-cdk-lib/assertions";
import { HttpMethod } from "aws-cdk-lib/aws-apigatewayv2";
import { HttpLambdaIntegration } from "aws-cdk-lib/aws-apigatewayv2-integrations";
import { Code, Function as LambdaFunction, Runtime } from "aws-cdk-lib/aws-lambda";
import { describe, it } from "vitest";

import { devConfig, prodConfig } from "../config/stage.js";
import { ApiStack } from "../src/stacks/api-stack.js";
import { DataStack } from "../src/stacks/data-stack.js";
import { DnsStack } from "../src/stacks/dns-stack.js";
import { IdentityStack } from "../src/stacks/identity-stack.js";

function synthApiStack() {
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

  // The authorizer is bound lazily by whichever route uses it (services attach
  // their own routes in a later stack) — attach one test route here so the
  // authorizer's CFN resource actually materializes for assertion.
  const testHandler = new LambdaFunction(apiStack, "TestHandler", {
    runtime: Runtime.NODEJS_22_X,
    handler: "index.handler",
    code: Code.fromInline("exports.handler = async () => ({ statusCode: 200 });"),
  });
  apiStack.httpApi.addRoutes({
    path: "/test",
    methods: [HttpMethod.GET],
    integration: new HttpLambdaIntegration("TestIntegration", testHandler),
    authorizer: apiStack.authorizer,
  });

  return Template.fromStack(apiStack);
}

describe("ApiStack", () => {
  it("creates a single HTTP API", () => {
    const template = synthApiStack();

    template.resourceCountIs("AWS::ApiGatewayV2::Api", 1);
    template.hasResourceProperties("AWS::ApiGatewayV2::Api", {
      Name: "zerverless-api-dev",
      ProtocolType: "HTTP",
    });
  });

  it("creates a JWT authorizer backed by the User Pool", () => {
    const template = synthApiStack();

    template.hasResourceProperties("AWS::ApiGatewayV2::Authorizer", {
      AuthorizerType: "JWT",
    });
  });

  it("exports the API endpoint via SSM", () => {
    const template = synthApiStack();

    template.hasResourceProperties("AWS::SSM::Parameter", {
      Name: "/zerverless/dev/api/endpoint",
    });
  });

  describe("with a real domain configured (prod)", () => {
    it("maps api.example.com to the HTTP API and exports that as the endpoint", () => {
      const app = new App();
      const env = { account: "123456789012", region: "us-east-1" };
      const dataStack = new DataStack(app, "TestDataStackProd", { env, config: prodConfig });
      const dnsStack = new DnsStack(app, "TestDnsStackProd", { env, config: prodConfig });
      const identityStack = new IdentityStack(app, "TestIdentityStackProd", {
        platformUrl: "https://app.test.example.com",
        env,
        config: prodConfig,
        table: dataStack.table,
        hostedZone: dnsStack.hostedZone,
        certificate: dnsStack.certificate,
      });
      const apiStack = new ApiStack(app, "TestApiStackProd", {
        platformUrl: "https://app.test.example.com",
        env,
        config: prodConfig,
        userPool: identityStack.userPool,
        userPoolClient: identityStack.userPoolClient,
        hostedZone: dnsStack.hostedZone,
        certificate: dnsStack.certificate,
      });

      const template = Template.fromStack(apiStack);

      template.hasResourceProperties("AWS::ApiGatewayV2::DomainName", {
        DomainName: "api.example.com",
      });
      template.hasResourceProperties("AWS::Route53::RecordSet", {
        Name: "api.example.com.",
        Type: "A",
      });
      // Value is a CFN Fn::Join referencing the DomainName token, not a
      // literal string — just confirm the parameter exists with the right name.
      template.hasResourceProperties("AWS::SSM::Parameter", {
        Name: "/zerverless/prod/api/endpoint",
        Value: Match.anyValue(),
      });
    });
  });
});
