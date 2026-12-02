import { App } from "aws-cdk-lib";
import { Template } from "aws-cdk-lib/assertions";
import { describe, expect, it } from "vitest";

import { devConfig } from "../config/stage.js";
import { EventsStack } from "../src/stacks/events-stack.js";

describe("EventsStack", () => {
  it("creates one named EventBridge bus", () => {
    const app = new App();
    const stack = new EventsStack(app, "TestEventsStack", {
      env: { account: "123456789012", region: "us-east-1" },
      config: devConfig,
    });

    const template = Template.fromStack(stack);

    template.resourceCountIs("AWS::Events::EventBus", 1);
    template.hasResourceProperties("AWS::Events::EventBus", {
      Name: "zerverless-events-dev",
    });
  });

  it("exports the bus name via SSM", () => {
    const app = new App();
    const stack = new EventsStack(app, "TestEventsStack", {
      env: { account: "123456789012", region: "us-east-1" },
      config: devConfig,
    });

    const template = Template.fromStack(stack);

    template.hasResourceProperties("AWS::SSM::Parameter", {
      Name: "/zerverless/dev/events/bus-name",
    });
  });

  it("declares only the bus and its SSM export — no rules or consumers yet", () => {
    const app = new App();
    const stack = new EventsStack(app, "TestEventsStack", {
      env: { account: "123456789012", region: "us-east-1" },
      config: devConfig,
    });

    const template = Template.fromStack(stack);
    const resourceTypes = Object.values(
      template.toJSON().Resources as Record<string, { Type: string }>,
    ).map((resource) => resource.Type);

    expect(resourceTypes.sort()).toEqual(["AWS::Events::EventBus", "AWS::SSM::Parameter"].sort());
  });
});
