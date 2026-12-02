import { CloudFormationClient, ListStacksCommand } from "@aws-sdk/client-cloudformation";
import { CloudWatchClient, ListMetricsCommand } from "@aws-sdk/client-cloudwatch";
import { CloudWatchLogsClient, DescribeLogGroupsCommand } from "@aws-sdk/client-cloudwatch-logs";
import { DynamoDBClient, ListTablesCommand } from "@aws-sdk/client-dynamodb";
import { LambdaClient, ListFunctionsCommand } from "@aws-sdk/client-lambda";
import { GetParameterCommand, SSMClient } from "@aws-sdk/client-ssm";
import { GetCallerIdentityCommand, STSClient } from "@aws-sdk/client-sts";
import { assumeCustomerRole, AssumeRoleError } from "@zerverless/aws";
import type { AwsCredentials } from "@zerverless/aws";

import type {
  AssumeOutcome,
  BootstrapOutcome,
  ConnectionProbe,
  ProbeOutcome,
  ReadProbeResult,
} from "../validation/probe.js";

/**
 * The real `ConnectionProbe`. Every method returns an outcome object rather
 * than throwing: a denied probe is expected input to the validator, not an
 * exceptional condition, and the validator's job is to turn it into guidance.
 */

/**
 * One representative call per service family, chosen because each needs no
 * pre-existing resource to succeed — an empty account still returns an empty
 * list rather than an error, so a failure here is genuinely a permission
 * failure. Exhaustive action coverage is asserted against the published
 * template instead (infrastructure/test/aws-connect-template.test.ts).
 */
const READ_PROBES = [
  {
    action: "lambda:ListFunctions",
    run: async (credentials: AwsCredentials, region: string) => {
      const client = new LambdaClient({ region, credentials });
      try {
        await client.send(new ListFunctionsCommand({ MaxItems: 1 }));
      } finally {
        client.destroy();
      }
    },
  },
  {
    action: "cloudformation:ListStacks",
    run: async (credentials: AwsCredentials, region: string) => {
      const client = new CloudFormationClient({ region, credentials });
      try {
        await client.send(new ListStacksCommand({}));
      } finally {
        client.destroy();
      }
    },
  },
  {
    action: "logs:DescribeLogGroups",
    run: async (credentials: AwsCredentials, region: string) => {
      const client = new CloudWatchLogsClient({ region, credentials });
      try {
        await client.send(new DescribeLogGroupsCommand({ limit: 1 }));
      } finally {
        client.destroy();
      }
    },
  },
  {
    action: "cloudwatch:ListMetrics",
    run: async (credentials: AwsCredentials, region: string) => {
      const client = new CloudWatchClient({ region, credentials });
      try {
        await client.send(new ListMetricsCommand({ Namespace: "AWS/Lambda" }));
      } finally {
        client.destroy();
      }
    },
  },
  {
    action: "dynamodb:ListTables",
    run: async (credentials: AwsCredentials, region: string) => {
      const client = new DynamoDBClient({ region, credentials });
      try {
        await client.send(new ListTablesCommand({ Limit: 1 }));
      } finally {
        client.destroy();
      }
    },
  },
] as const;

async function callerIdentity(
  credentials: AwsCredentials,
  region: string,
): Promise<string | undefined> {
  const client = new STSClient({ region, credentials });
  try {
    const result = await client.send(new GetCallerIdentityCommand({}));
    return result.Account;
  } finally {
    client.destroy();
  }
}

async function assume(
  input: {
    roleArn: string;
    externalId: string;
    region: string;
    sessionName: string;
  },
  credentials?: AwsCredentials,
): Promise<AssumeOutcome> {
  try {
    const session = await assumeCustomerRole({ ...input, credentials });
    const accountId = await callerIdentity(session.credentials, input.region);
    if (!accountId) {
      return { ok: false, failure: "unknown", message: "GetCallerIdentity returned no account." };
    }
    return { ok: true, accountId, credentials: session.credentials };
  } catch (error) {
    if (error instanceof AssumeRoleError) {
      return { ok: false, failure: error.failure, message: error.message };
    }
    return {
      ok: false,
      failure: "unknown",
      message: error instanceof Error ? error.name : "AssumeRole failed",
    };
  }
}

export function createAwsProbe(): ConnectionProbe {
  return {
    assume: (input) => assume(input),

    assumeWithSession: ({ credentials, ...input }) => assume(input, credentials),

    async probeReadPermissions(credentials, region): Promise<ReadProbeResult[]> {
      return Promise.all(
        READ_PROBES.map(async (probe): Promise<ReadProbeResult> => {
          try {
            await probe.run(credentials, region);
            return { action: probe.action, ok: true };
          } catch (error) {
            return {
              action: probe.action,
              ok: false,
              message: error instanceof Error ? error.name : "denied",
            };
          }
        }),
      );
    },

    async probeRegion(credentials, region): Promise<ProbeOutcome> {
      try {
        // GetCallerIdentity needs no permission at all, so a failure here is
        // about the region itself (not enabled, no endpoint) rather than IAM.
        await callerIdentity(credentials, region);
        return { ok: true };
      } catch (error) {
        return { ok: false, message: error instanceof Error ? error.name : "unreachable" };
      }
    },

    async readBootstrapVersion(credentials, region, qualifier): Promise<BootstrapOutcome> {
      const client = new SSMClient({ region, credentials });
      try {
        const result = await client.send(
          new GetParameterCommand({ Name: `/cdk-bootstrap/${qualifier}/version` }),
        );
        return { ok: true, version: result.Parameter?.Value };
      } catch (error) {
        return { ok: false, message: error instanceof Error ? error.name : "not bootstrapped" };
      } finally {
        client.destroy();
      }
    },
  };
}
