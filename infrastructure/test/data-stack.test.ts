import { App } from "aws-cdk-lib";
import { Template } from "aws-cdk-lib/assertions";
import { describe, expect, it } from "vitest";

import { devConfig, prodConfig } from "../config/stage.js";
import { DataStack } from "../src/stacks/data-stack.js";

describe("DataStack", () => {
  it("creates the shared table with PK/SK and one overloaded GSI", () => {
    const app = new App();
    const stack = new DataStack(app, "TestDataStack", {
      env: { account: "123456789012", region: "us-east-1" },
      config: devConfig,
    });

    const template = Template.fromStack(stack);

    template.hasResourceProperties("AWS::DynamoDB::Table", {
      TableName: "zerverless-core-dev",
      BillingMode: "PAY_PER_REQUEST",
      KeySchema: [
        { AttributeName: "PK", KeyType: "HASH" },
        { AttributeName: "SK", KeyType: "RANGE" },
      ],
      GlobalSecondaryIndexes: [
        {
          IndexName: "GSI1",
          KeySchema: [
            { AttributeName: "GSI1PK", KeyType: "HASH" },
            { AttributeName: "GSI1SK", KeyType: "RANGE" },
          ],
        },
      ],
    });
  });

  it("enables point-in-time recovery on prod but not dev", () => {
    const devApp = new App();
    const devStack = new DataStack(devApp, "TestDataStackDev", {
      env: { account: "123456789012", region: "us-east-1" },
      config: devConfig,
    });
    Template.fromStack(devStack).hasResourceProperties("AWS::DynamoDB::Table", {
      PointInTimeRecoverySpecification: { PointInTimeRecoveryEnabled: false },
    });

    const prodApp = new App();
    const prodStack = new DataStack(prodApp, "TestDataStackProd", {
      env: { account: "123456789012", region: "us-east-1" },
      config: prodConfig,
    });
    Template.fromStack(prodStack).hasResourceProperties("AWS::DynamoDB::Table", {
      PointInTimeRecoverySpecification: { PointInTimeRecoveryEnabled: true },
    });
  });

  it("enables deletion protection on prod but not dev", () => {
    const devApp = new App();
    const devStack = new DataStack(devApp, "TestDataStackDev", {
      env: { account: "123456789012", region: "us-east-1" },
      config: devConfig,
    });
    Template.fromStack(devStack).hasResourceProperties("AWS::DynamoDB::Table", {
      DeletionProtectionEnabled: false,
    });

    const prodApp = new App();
    const prodStack = new DataStack(prodApp, "TestDataStackProd", {
      env: { account: "123456789012", region: "us-east-1" },
      config: prodConfig,
    });
    Template.fromStack(prodStack).hasResourceProperties("AWS::DynamoDB::Table", {
      DeletionProtectionEnabled: true,
    });
  });

  it("retains the table on prod and destroys it on dev", () => {
    const devApp = new App();
    const devStack = new DataStack(devApp, "TestDataStackDev", {
      env: { account: "123456789012", region: "us-east-1" },
      config: devConfig,
    });
    Template.fromStack(devStack).hasResource("AWS::DynamoDB::Table", {
      DeletionPolicy: "Delete",
    });

    const prodApp = new App();
    const prodStack = new DataStack(prodApp, "TestDataStackProd", {
      env: { account: "123456789012", region: "us-east-1" },
      config: prodConfig,
    });
    Template.fromStack(prodStack).hasResource("AWS::DynamoDB::Table", {
      DeletionPolicy: "Retain",
    });
  });

  it("declares only the table, its GSI, and two SSM export parameters", () => {
    const app = new App();
    const stack = new DataStack(app, "TestDataStack", {
      env: { account: "123456789012", region: "us-east-1" },
      config: devConfig,
    });

    const template = Template.fromStack(stack);
    const resourceTypes = Object.values(
      template.toJSON().Resources as Record<string, { Type: string }>,
    ).map((resource) => resource.Type);

    expect(resourceTypes.sort()).toEqual(
      ["AWS::DynamoDB::Table", "AWS::SSM::Parameter", "AWS::SSM::Parameter"].sort(),
    );
  });
});
