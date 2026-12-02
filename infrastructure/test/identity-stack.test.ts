import { App } from "aws-cdk-lib";
import { Match, Template } from "aws-cdk-lib/assertions";
import { describe, expect, it } from "vitest";

import { devConfig, prodConfig } from "../config/stage.js";
import { DataStack } from "../src/stacks/data-stack.js";
import { DnsStack } from "../src/stacks/dns-stack.js";
import { IdentityStack } from "../src/stacks/identity-stack.js";

function synthIdentityStack() {
  const app = new App();
  const env = { account: "123456789012", region: "us-east-1" };
  const dataStack = new DataStack(app, "TestDataStack", { env, config: devConfig });
  const stack = new IdentityStack(app, "TestIdentityStack", { platformUrl: "https://app.test.example.com",
    env,
    config: devConfig,
    table: dataStack.table,
  });
  return Template.fromStack(stack);
}

describe("IdentityStack", () => {
  it("creates a User Pool with email sign-in and a 12-character password policy", () => {
    const template = synthIdentityStack();

    template.hasResourceProperties("AWS::Cognito::UserPool", {
      UserPoolName: "zerverless-users-dev",
      Policies: {
        PasswordPolicy: {
          MinimumLength: 12,
          RequireLowercase: true,
          RequireUppercase: true,
          RequireNumbers: true,
          RequireSymbols: true,
        },
      },
    });
  });

  it("keeps the original email active until a changed email is verified", () => {
    const template = synthIdentityStack();

    template.hasResourceProperties("AWS::Cognito::UserPool", {
      UserAttributeUpdateSettings: { AttributesRequireVerificationBeforeUpdate: ["email"] },
    });
  });

  it("enables optional TOTP MFA and no SMS", () => {
    const template = synthIdentityStack();

    template.hasResourceProperties("AWS::Cognito::UserPool", {
      MfaConfiguration: "OPTIONAL",
      EnabledMfas: ["SOFTWARE_TOKEN_MFA"],
    });
  });

  it("creates no identity providers or OAuth secrets — email/password only (ADR 011)", () => {
    const template = synthIdentityStack();

    template.resourceCountIs("AWS::Cognito::UserPoolIdentityProvider", 0);
    template.resourceCountIs("AWS::SecretsManager::Secret", 0);
  });

  it("creates a public web client supporting only Cognito's own user pool", () => {
    const template = synthIdentityStack();

    template.hasResourceProperties("AWS::Cognito::UserPoolClient", {
      ClientName: "zerverless-web-dev",
      GenerateSecret: false,
      SupportedIdentityProviders: ["COGNITO"],
      PreventUserExistenceErrors: "ENABLED",
    });
  });

  it("exports the User Pool id and client id via SSM", () => {
    const template = synthIdentityStack();

    template.hasResourceProperties("AWS::SSM::Parameter", {
      Name: "/zerverless/dev/identity/user-pool-id",
    });
    template.hasResourceProperties("AWS::SSM::Parameter", {
      Name: "/zerverless/dev/identity/user-pool-client-id",
    });
  });

  it("exports the Hosted UI domain via SSM", () => {
    const template = synthIdentityStack();

    template.hasResourceProperties("AWS::SSM::Parameter", {
      Name: "/zerverless/dev/identity/hosted-ui-domain",
    });
  });

  it("attaches exactly the PreSignUp and PostConfirmation Lambda triggers to the User Pool", () => {
    const template = synthIdentityStack();

    template.resourceCountIs("AWS::Lambda::Function", 2);

    const userPools = template.findResources("AWS::Cognito::UserPool") as Record<
      string,
      { Properties: { LambdaConfig?: Record<string, unknown> } }
    >;
    const lambdaConfig = Object.values(userPools)[0]?.Properties.LambdaConfig;
    expect(lambdaConfig ? Object.keys(lambdaConfig).sort() : []).toEqual(["PostConfirmation", "PreSignUp"]);
  });

  it("passes the stage's sign-up policy to PreSignUp (invite-only by default) — ADR 036", () => {
    const template = synthIdentityStack();

    template.hasResourceProperties("AWS::Lambda::Function", {
      Environment: {
        Variables: Match.objectLike({
          SIGN_UP_MODE: "invite-only",
          ADMIN_EMAILS: "admin@example.com",
          ALLOWED_EMAIL_DOMAINS: "",
        }),
      },
    });
  });

  it("derives OAuth callback and logout URLs from the platform URL plus local dev origins", () => {
    const template = synthIdentityStack();

    template.hasResourceProperties("AWS::Cognito::UserPoolClient", {
      CallbackURLs: ["https://app.test.example.com/auth/callback", "http://localhost:5173/auth/callback"],
      LogoutURLs: ["https://app.test.example.com", "http://localhost:5173"],
    });
  });

  it("runs both triggers with tracing active and bounded-retention log groups", () => {
    const template = synthIdentityStack();

    template.hasResourceProperties("AWS::Lambda::Function", {
      Runtime: "nodejs22.x",
      Architectures: ["arm64"],
      TracingConfig: { Mode: "Active" },
    });
    template.resourceCountIs("AWS::Logs::LogGroup", 2);
    template.hasResourceProperties("AWS::Logs::LogGroup", { RetentionInDays: 30 });
  });

  it("creates a combined error/throttle alarm for both triggers (critical: a failure orphans or blocks users)", () => {
    const template = synthIdentityStack();

    template.resourceCountIs("AWS::CloudWatch::Alarm", 2);
    template.hasResourceProperties("AWS::CloudWatch::Alarm", {
      Threshold: 1,
      Metrics: Match.arrayWith([
        Match.objectLike({ Expression: "errors + throttles" }),
      ]),
    });
  });

  it("uses a per-account Cognito prefix domain when no domain is configured — globally unique", () => {
    const template = synthIdentityStack();

    template.hasResourceProperties("AWS::Cognito::UserPoolDomain", {
      Domain: "zerverless-dev-123456789012",
    });
  });

  describe("with a real domain configured (prod)", () => {
    function synthProdIdentityStack() {
      const app = new App();
      const env = { account: "123456789012", region: "us-east-1" };
      const dataStack = new DataStack(app, "TestDataStackProd", { env, config: prodConfig });
      const dnsStack = new DnsStack(app, "TestDnsStackProd", { env, config: prodConfig });
      const stack = new IdentityStack(app, "TestIdentityStackProd", { platformUrl: "https://app.test.example.com",
        env,
        config: prodConfig,
        table: dataStack.table,
        hostedZone: dnsStack.hostedZone,
        certificate: dnsStack.certificate,
      });
      return Template.fromStack(stack);
    }

    it("uses the real auth.example.com custom domain instead of a Cognito prefix domain", () => {
      const template = synthProdIdentityStack();

      template.hasResourceProperties("AWS::Cognito::UserPoolDomain", {
        Domain: "auth.example.com",
      });
      template.resourceCountIs("AWS::Route53::RecordSet", 1);
      template.hasResourceProperties("AWS::Route53::RecordSet", {
        Name: "auth.example.com.",
        Type: "A",
      });
    });

    it("exports the Hosted UI domain via SSM", () => {
      const template = synthProdIdentityStack();

      template.hasResourceProperties("AWS::SSM::Parameter", {
        Name: "/zerverless/prod/identity/hosted-ui-domain",
      });
    });
  });
});
