import { App } from "aws-cdk-lib";
import { Template } from "aws-cdk-lib/assertions";
import { describe, expect, it } from "vitest";

import { devConfig } from "../config/stage.js";
import { FoundationStack } from "../src/stacks/foundation-stack.js";

describe("FoundationStack", () => {
  it("creates an SSM parameter marking the stage as deployed", () => {
    const app = new App();
    const stack = new FoundationStack(app, "TestFoundationStack", {
      env: { account: "123456789012", region: "us-east-1" },
      config: devConfig,
    });

    const template = Template.fromStack(stack);

    template.hasResourceProperties("AWS::SSM::Parameter", {
      Name: "/zerverless/dev/foundation/deployed",
    });
  });

  it("does not declare any resource beyond the foundation marker", () => {
    const app = new App();
    const stack = new FoundationStack(app, "TestFoundationStack", {
      env: { account: "123456789012", region: "us-east-1" },
      config: devConfig,
    });

    const template = Template.fromStack(stack);
    const resourceTypes = Object.values(
      template.toJSON().Resources as Record<string, { Type: string }>,
    ).map((resource) => resource.Type);

    expect(resourceTypes).toEqual(["AWS::SSM::Parameter"]);
  });
});
