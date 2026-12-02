import { CloudWatchClient, GetMetricDataCommand } from "@aws-sdk/client-cloudwatch";
import type { Dimension } from "@aws-sdk/client-cloudwatch";

import type { AwsCredentials } from "../sts.js";

/** One metric's recent datapoints, for Operate's investigation/monitoring telemetry (docs/architecture.md — "may use: CloudWatch metrics"). */
export interface MetricSeries {
  metricName: string;
  timestamps: string[];
  values: number[];
}

export interface FetchMetricInput {
  namespace: string;
  metricName: string;
  dimensions: Dimension[];
  statistic: "Sum" | "Average" | "Maximum";
  sinceMs: number;
  periodSeconds?: number;
}

/** The customer's read role already grants `cloudwatch:GetMetricData` (ADR 004/014). */
export async function fetchMetricSeries(
  credentials: AwsCredentials,
  region: string,
  input: FetchMetricInput,
): Promise<MetricSeries> {
  const client = new CloudWatchClient({ region, credentials });
  try {
    const result = await client.send(
      new GetMetricDataCommand({
        StartTime: new Date(input.sinceMs),
        EndTime: new Date(),
        MetricDataQueries: [
          {
            Id: "m1",
            MetricStat: {
              Metric: { Namespace: input.namespace, MetricName: input.metricName, Dimensions: input.dimensions },
              Period: input.periodSeconds ?? 300,
              Stat: input.statistic,
            },
          },
        ],
      }),
    );
    const series = result.MetricDataResults?.[0];
    return {
      metricName: input.metricName,
      timestamps: (series?.Timestamps ?? []).map((t) => t.toISOString()),
      values: series?.Values ?? [],
    };
  } finally {
    client.destroy();
  }
}
