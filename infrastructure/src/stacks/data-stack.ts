import { Stack, type StackProps } from "aws-cdk-lib";
import { AttributeType, BillingMode, Table } from "aws-cdk-lib/aws-dynamodb";
import { StringParameter } from "aws-cdk-lib/aws-ssm";
import type { Construct } from "constructs";

import type { StageConfig } from "../../config/stage.js";

export interface DataStackProps extends StackProps {
  config: StageConfig;
}

/**
 * The shared single-table DynamoDB design (ADR 007/010): one table, one
 * overloaded GSI, reused by every backend service's own entity types.
 * Per-service write access is restricted at the IAM layer by each service's
 * own stack (see identity-service-stack.ts) — this stack only owns the table.
 */
export class DataStack extends Stack {
  public readonly table: Table;

  constructor(scope: Construct, id: string, props: DataStackProps) {
    super(scope, id, props);
    const { config } = props;

    this.table = new Table(this, "CoreTable", {
      tableName: `zerverless-core-${config.stage}`,
      partitionKey: { name: "PK", type: AttributeType.STRING },
      sortKey: { name: "SK", type: AttributeType.STRING },
      billingMode: BillingMode.PAY_PER_REQUEST,
      pointInTimeRecoverySpecification: {
        pointInTimeRecoveryEnabled: config.stage === "prod",
      },
      // Guards against exactly what happened during the first prod deploy:
      // a stack accidentally torn down while the table underneath it holds
      // (or is about to hold) real data. removalPolicy alone only protects
      // the table when its own stack is deleted through CloudFormation —
      // this also blocks a direct DeleteTable call.
      deletionProtection: config.retainData,
      removalPolicy: config.statefulRemovalPolicy,
    });

    this.table.addGlobalSecondaryIndex({
      indexName: "GSI1",
      partitionKey: { name: "GSI1PK", type: AttributeType.STRING },
      sortKey: { name: "GSI1SK", type: AttributeType.STRING },
    });

    new StringParameter(this, "TableNameParameter", {
      parameterName: `/zerverless/${config.stage}/data/table-name`,
      stringValue: this.table.tableName,
      description: "Name of the shared single-table DynamoDB table (ADR 007/010).",
    });

    new StringParameter(this, "TableArnParameter", {
      parameterName: `/zerverless/${config.stage}/data/table-arn`,
      stringValue: this.table.tableArn,
      description: "ARN of the shared single-table DynamoDB table (ADR 007/010).",
    });
  }
}
