import { App } from "aws-cdk-lib";
import { Template } from "aws-cdk-lib/assertions";
import { describe, expect, it } from "vitest";

import { devConfig } from "../config/stage.js";
import { ApiStack } from "../src/stacks/api-stack.js";
import { DataStack } from "../src/stacks/data-stack.js";
import { DeploymentServiceStack } from "../src/stacks/deployment-service-stack.js";
import { EventsStack } from "../src/stacks/events-stack.js";
import { GenerationServiceStack } from "../src/stacks/generation-service-stack.js";
import { IdentityStack } from "../src/stacks/identity-stack.js";

/**
 * The validate CodeBuild projects run AI-generated code. Their roles must
 * never be able to write to any workspace's artifacts — only to the
 * isolated validation-results/ prefix (security fix, see ADR 027 Amendment 2).
 */
describe("validation build isolation", () => {
  const app = new App();
  const env = { account: "123456789012", region: "us-east-1" };
  const data = new DataStack(app, "Data", { env, config: devConfig });
  const identity = new IdentityStack(app, "Identity", {
    env,
    config: devConfig,
    table: data.table,
    platformUrl: "https://app.test.example.com",
  });
  const api = new ApiStack(app, "Api", {
    env,
    config: devConfig,
    userPool: identity.userPool,
    userPoolClient: identity.userPoolClient,
    platformUrl: "https://app.test.example.com",
  });
  const events = new EventsStack(app, "Events", { env, config: devConfig });
  const common = {
    env,
    config: devConfig,
    table: data.table,
    httpApi: api.httpApi,
    authorizer: api.authorizer,
    eventBus: events.eventBus,
  };
  const generation = new GenerationServiceStack(app, "Generation", common);
  const deployment = new DeploymentServiceStack(app, "Deployment", {
    ...common,
    artifactsBucket: generation.artifactsBucket,
  });

  function validateRoleS3Writes(template: Template, rolePrefix: string): string[] {
    const policies = template.findResources("AWS::IAM::Policy") as Record<
      string,
      {
        Properties: {
          PolicyDocument: { Statement: { Action: string | string[]; Resource: unknown }[] };
          Roles: unknown;
        };
      }
    >;
    return Object.entries(policies)
      .filter(([logicalId]) => logicalId.startsWith(rolePrefix))
      .flatMap(([, policy]) => policy.Properties.PolicyDocument.Statement)
      .filter((statement) => {
        const actions = Array.isArray(statement.Action) ? statement.Action : [statement.Action];
        return actions.some((action) => /^s3:(Put|Delete|Abort)/.test(action));
      })
      .map((statement) => JSON.stringify(statement.Resource));
  }

  it.each([
    ["generation", () => Template.fromStack(generation), "GenerationValidateRole"],
    ["deployment", () => Template.fromStack(deployment), "DeploymentValidateRole"],
  ])("%s validate role can only write under validation-results/", (_name, template, rolePrefix) => {
    const writes = validateRoleS3Writes(template(), rolePrefix);
    expect(writes.length).toBeGreaterThan(0);
    for (const resource of writes) expect(resource).toContain("validation-results/*");
  });
});
