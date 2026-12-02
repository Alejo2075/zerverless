import { summarizeEvidence } from "@zerverless/agent";
import type { RawEvidenceItem } from "@zerverless/agent";
import {
  assumeCustomerRole,
  buildSessionName,
  createDocumentClient,
  createS3Client,
  fetchMetricSeries,
  fetchQueueState,
  fetchRecentExecutions,
  fetchRecentLogEvents,
  putObject,
  Table,
} from "@zerverless/aws";
import { loadInsightsServiceEnv } from "@zerverless/config";
import type { FindingEvidenceItem } from "@zerverless/domain";
import { createTelemetry } from "@zerverless/observability";

import { AwsConnectionReader } from "../repositories/aws-connection-reader.js";
import { DeploymentReader } from "../repositories/deployment-reader.js";
import { EnvironmentReader } from "../repositories/environment-reader.js";
import { WorkloadModelReader } from "../repositories/workload-model-reader.js";

export interface CollectTelemetryInput {
  investigationId: string;
  workspaceId: string;
  projectId: string;
  environmentName: string;
  question: string;
}

export interface CollectTelemetryOutput {
  investigationId: string;
  workspaceId: string;
  projectId: string;
  environmentName: string;
  question: string;
  evidence: FindingEvidenceItem[];
}

const MAX_RESOURCES_PER_SOURCE = 5;
const LOOKBACK_MS = 24 * 60 * 60 * 1000; // 24h — a reasonable default investigation window

/**
 * Collects docs/architecture.md's Operational Analysis inputs — "CloudWatch
 * logs, CloudWatch metrics, Resource configuration, Deployment history,
 * Queue state, Event flow, Step Functions execution history, Workload
 * relationships" — in one bounded pass. Each source is wrapped in its own
 * try/catch (mirrors `services/discovery`'s `CollectResources` isolation:
 * one throttled/unreachable source doesn't fail the whole investigation).
 * Raw payloads are written to S3, never passed through Step Functions state
 * (the 256KB limit `services/discovery`'s `normalize.ts` already had to
 * design around) — only `summarizeEvidence`'s redacted, truncated summaries
 * pass downstream to Bedrock.
 */
export function createCollectTelemetryHandler(deps: {
  environments: EnvironmentReader;
  connections: AwsConnectionReader;
  workloadModels: WorkloadModelReader;
  deployments: DeploymentReader;
  s3: ReturnType<typeof createS3Client>;
  evidenceBucketName: string;
}) {
  return async (input: CollectTelemetryInput): Promise<CollectTelemetryOutput> => {
    const raw: RawEvidenceItem[] = [];

    const environment = await deps.environments.get(input.workspaceId, input.projectId, input.environmentName);
    const connection = environment?.awsConnectionId
      ? await deps.connections.get(input.workspaceId, environment.awsConnectionId)
      : undefined;
    const workloadModel = await deps.workloadModels.get(input.workspaceId, input.projectId, input.environmentName);

    raw.push({
      kind: "config",
      rawText: JSON.stringify({
        resourceCount: workloadModel?.resources.length ?? 0,
        relationshipCount: workloadModel?.relationships.length ?? 0,
        resources: (workloadModel?.resources ?? []).slice(0, 20).map((r) => ({
          service: r.service,
          type: r.type,
          name: r.name,
          configuration: r.configuration,
        })),
      }),
    });

    try {
      const recentDeployments = (await deps.deployments.listForWorkspace(input.workspaceId))
        .filter((d) => d.projectId === input.projectId && d.environmentName === input.environmentName)
        .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
        .slice(0, 5);
      raw.push({
        kind: "deployment",
        rawText: JSON.stringify(
          recentDeployments.map((d) => ({ status: d.status, startedAt: d.startedAt, completedAt: d.completedAt })),
        ),
      });
    } catch (error) {
      raw.push({ kind: "deployment", rawText: `Failed to read deployment history: ${String(error)}` });
    }

    if (connection?.readRoleArn && environment?.region) {
      try {
        const session = await assumeCustomerRole({
          roleArn: connection.readRoleArn,
          externalId: connection.externalId,
          sessionName: buildSessionName("insights", input.investigationId),
          region: environment.region,
        });
        const credentials = session.credentials;
        const region = environment.region;
        const resources = workloadModel?.resources ?? [];

        const lambdaResources = resources.filter((r) => r.service === "lambda").slice(0, MAX_RESOURCES_PER_SOURCE);
        for (const resource of lambdaResources) {
          try {
            const errors = await fetchMetricSeries(credentials, region, {
              namespace: "AWS/Lambda",
              metricName: "Errors",
              dimensions: [{ Name: "FunctionName", Value: resource.name }],
              statistic: "Sum",
              sinceMs: Date.now() - LOOKBACK_MS,
            });
            raw.push({ kind: "metric", rawText: `${resource.name} Errors: ${JSON.stringify(errors.values)}` });
          } catch (error) {
            raw.push({ kind: "metric", rawText: `Failed to fetch metrics for ${resource.name}: ${String(error)}` });
          }

          try {
            const logGroupName = `/aws/lambda/${resource.name}`;
            const events = await fetchRecentLogEvents(credentials, region, logGroupName, Date.now() - LOOKBACK_MS);
            raw.push({
              kind: "log",
              rawText: `${logGroupName}:\n${events.map((e) => e.message).join("\n")}`,
            });
          } catch (error) {
            raw.push({ kind: "log", rawText: `Failed to fetch logs for ${resource.name}: ${String(error)}` });
          }
        }

        const queueResources = resources.filter((r) => r.service === "sqs").slice(0, MAX_RESOURCES_PER_SOURCE);
        for (const resource of queueResources) {
          try {
            const queueUrl = resource.configuration.queueUrl;
            if (typeof queueUrl !== "string") continue;
            const state = await fetchQueueState(credentials, region, queueUrl);
            raw.push({ kind: "config", rawText: `${resource.name} queue state: ${JSON.stringify(state)}` });
          } catch (error) {
            raw.push({ kind: "config", rawText: `Failed to fetch queue state for ${resource.name}: ${String(error)}` });
          }
        }

        const stateMachineResources = resources
          .filter((r) => r.service === "step-functions")
          .slice(0, MAX_RESOURCES_PER_SOURCE);
        for (const resource of stateMachineResources) {
          try {
            const executions = await fetchRecentExecutions(credentials, region, resource.arn, 10);
            raw.push({ kind: "config", rawText: `${resource.name} recent executions: ${JSON.stringify(executions)}` });
          } catch (error) {
            raw.push({ kind: "config", rawText: `Failed to fetch executions for ${resource.name}: ${String(error)}` });
          }
        }
      } catch (error) {
        raw.push({ kind: "config", rawText: `Could not assume the read role for live telemetry: ${String(error)}` });
      }
    }

    const s3Key = `investigations/${input.investigationId}/raw-evidence.json`;
    await putObject(deps.s3, deps.evidenceBucketName, s3Key, JSON.stringify(raw));

    const evidence = summarizeEvidence(raw).map((item) => ({ ...item, s3Ref: item.s3Ref ?? s3Key }));

    return {
      investigationId: input.investigationId,
      workspaceId: input.workspaceId,
      projectId: input.projectId,
      environmentName: input.environmentName,
      question: input.question,
      evidence,
    };
  };
}

const env = loadInsightsServiceEnv();
createTelemetry("insights-collect-telemetry");
const table = new Table(createDocumentClient(), env.TABLE_NAME, env.GSI1_NAME);

export const handler = createCollectTelemetryHandler({
  environments: new EnvironmentReader(table),
  connections: new AwsConnectionReader(table),
  workloadModels: new WorkloadModelReader(table),
  deployments: new DeploymentReader(table),
  s3: createS3Client(process.env.AWS_REGION ?? "us-east-1"),
  evidenceBucketName: env.EVIDENCE_BUCKET_NAME,
});
