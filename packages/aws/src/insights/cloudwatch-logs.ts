import { CloudWatchLogsClient, FilterLogEventsCommand } from "@aws-sdk/client-cloudwatch-logs";

import type { AwsCredentials } from "../sts.js";

/** One log line, for Operate's investigation/monitoring telemetry (docs/architecture.md — "may use: CloudWatch logs"). */
export interface LogEvent {
  timestamp: number;
  message: string;
}

const MAX_EVENTS = 200;

/** Reads recent log events for one log group — the customer's own read role already grants `logs:FilterLogEvents` (ADR 004/014). */
export async function fetchRecentLogEvents(
  credentials: AwsCredentials,
  region: string,
  logGroupName: string,
  sinceMs: number,
): Promise<LogEvent[]> {
  const client = new CloudWatchLogsClient({ region, credentials });
  try {
    const result = await client.send(
      new FilterLogEventsCommand({
        logGroupName,
        startTime: sinceMs,
        limit: MAX_EVENTS,
      }),
    );
    return (result.events ?? [])
      .filter((event) => event.timestamp !== undefined && event.message !== undefined)
      .map((event) => ({ timestamp: event.timestamp as number, message: event.message as string }));
  } finally {
    client.destroy();
  }
}
