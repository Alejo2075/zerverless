import { ListExecutionsCommand, SFNClient } from "@aws-sdk/client-sfn";

import type { AwsCredentials } from "../sts.js";

export interface ExecutionSummary {
  name: string;
  status: string;
  startDate?: string;
  stopDate?: string;
}

/** The customer's read role grants `states:ListExecutions` (ADR 004/014). */
export async function fetchRecentExecutions(
  credentials: AwsCredentials,
  region: string,
  stateMachineArn: string,
  maxResults = 20,
): Promise<ExecutionSummary[]> {
  const client = new SFNClient({ region, credentials });
  try {
    const result = await client.send(
      new ListExecutionsCommand({ stateMachineArn, maxResults }),
    );
    return (result.executions ?? []).map((execution) => ({
      name: execution.name ?? "",
      status: execution.status ?? "UNKNOWN",
      startDate: execution.startDate?.toISOString(),
      stopDate: execution.stopDate?.toISOString(),
    }));
  } finally {
    client.destroy();
  }
}
