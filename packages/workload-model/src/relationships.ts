import type {
  RawApiGatewayResource,
  RawCollectionResult,
  RawCognitoResource,
  RawDynamoDbResource,
  RawEventBridgeResource,
  RawS3Resource,
  RawSnsResource,
  RawSqsResource,
  RawStepFunctionsResource,
} from "./raw.js";
import type { ResourceRelationship, WorkloadResource } from "./resource.js";

const byArn = (resources: WorkloadResource[]): Map<string, WorkloadResource> =>
  new Map(resources.map((r) => [r.arn, r]));

/**
 * Infers relationships from ARN references already present on both sides of
 * an edge — never from raw SDK responses (ADR 017). Takes the raw collection
 * results only to read the ARN-reference fields the normalized model
 * deliberately doesn't keep (e.g. `eventSourceArns`); it never re-derives
 * anything from a raw response that isn't already an ARN pointing at another
 * already-normalized resource.
 */
export function buildRelationships(
  resources: WorkloadResource[],
  raw: RawCollectionResult[],
): ResourceRelationship[] {
  const resourceByArn = byArn(resources);
  const edges: ResourceRelationship[] = [];
  // Some edges are visible from both sides (a Lambda's own event-source ARNs
  // and its trigger's consumer ARNs describe the same relationship) — dedupe
  // rather than emit it twice.
  const seen = new Set<string>();

  const addEdge = (fromArn: string, toArn: string, kind: ResourceRelationship["kind"]): void => {
    const from = resourceByArn.get(fromArn);
    const to = resourceByArn.get(toArn);
    if (!from || !to) return; // one side wasn't collected (unsupported service, or collection failed) — skip rather than guess
    const key = `${from.id}>${to.id}>${kind}`;
    if (seen.has(key)) return;
    seen.add(key);
    edges.push({ fromResourceId: from.id, toResourceId: to.id, kind });
  };

  for (const result of raw) {
    if (result.error) continue;
    switch (result.service) {
      case "lambda":
        for (const fn of result.resources as { arn: string; eventSourceArns: string[] }[]) {
          for (const sourceArn of fn.eventSourceArns) addEdge(sourceArn, fn.arn, "triggers");
        }
        break;
      case "api-gateway":
        for (const api of result.resources as RawApiGatewayResource[]) {
          for (const route of api.routes) {
            if (route.targetLambdaArn) addEdge(api.arn, route.targetLambdaArn, "routes-to");
          }
        }
        break;
      case "dynamodb":
        for (const table of result.resources as RawDynamoDbResource[]) {
          for (const consumerArn of table.streamConsumerArns) {
            addEdge(table.arn, consumerArn, "triggers");
          }
        }
        break;
      case "sqs":
        for (const queue of result.resources as RawSqsResource[]) {
          for (const consumerArn of queue.consumerLambdaArns) {
            addEdge(queue.arn, consumerArn, "triggers");
          }
          if (queue.deadLetterTargetArn) addEdge(queue.arn, queue.deadLetterTargetArn, "writes");
        }
        break;
      case "eventbridge":
        for (const rule of result.resources as RawEventBridgeResource[]) {
          for (const targetArn of rule.targetArns) addEdge(rule.arn, targetArn, "triggers");
        }
        break;
      case "step-functions":
        for (const machine of result.resources as RawStepFunctionsResource[]) {
          for (const lambdaArn of machine.referencedLambdaArns) {
            addEdge(machine.arn, lambdaArn, "invokes");
          }
        }
        break;
      case "sns":
        for (const topic of result.resources as RawSnsResource[]) {
          for (const endpointArn of topic.subscribedEndpointArns) {
            addEdge(topic.arn, endpointArn, "triggers");
          }
        }
        break;
      case "s3":
        for (const bucket of result.resources as RawS3Resource[]) {
          for (const lambdaArn of bucket.notificationLambdaArns) {
            addEdge(bucket.arn, lambdaArn, "triggers");
          }
        }
        break;
      case "cognito":
        for (const pool of result.resources as RawCognitoResource[]) {
          for (const lambdaArn of pool.triggerLambdaArns) addEdge(pool.arn, lambdaArn, "invokes");
        }
        break;
      // "cloudwatch" log groups have no outbound reference fields to infer from.
    }
  }

  return edges;
}
