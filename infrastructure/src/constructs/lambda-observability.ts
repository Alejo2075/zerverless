import { MathExpression } from "aws-cdk-lib/aws-cloudwatch";
import type { NodejsFunction } from "aws-cdk-lib/aws-lambda-nodejs";
import { LogGroup, RetentionDays } from "aws-cdk-lib/aws-logs";
import type { Construct } from "constructs";

import type { StageConfig } from "../../config/stage.js";

/**
 * Bounded-retention log group for one Lambda function (aws-cdk-ts-infra
 * skill's Lambda default) — created before the function itself, since
 * `NodejsFunction.logGroup` takes it as a prop rather than adopting the
 * CDK-managed one `cdk.json`'s `useCdkManagedLogGroup` flag would otherwise
 * create with unbounded retention.
 */
export function createFunctionLogGroup(
  scope: Construct,
  id: string,
  config: StageConfig,
): LogGroup {
  return new LogGroup(scope, `${id}Logs`, {
    retention: RetentionDays.ONE_MONTH,
    removalPolicy: config.ephemeralRemovalPolicy,
  });
}

/**
 * Combined error/throttle alarm for one Lambda function, gated by `critical`
 * so the account stays inside CloudWatch's free tier (10 alarms/month) as
 * more services and functions are added — a per-function Errors+Throttles
 * pair (the previous default for every function) hit 138 alarms in dev alone
 * once all 7 services were wired up. `critical` is opt-in per call site:
 * only functions on the security boundary (cross-account trust, the ADR-005
 * human approval gate), the onboarding funnel's single point of failure, or
 * paid Bedrock calls get one — internal/read-only/list handlers don't. No
 * action is attached yet: there is no on-call/notification target in this
 * repo until Phase 8 (Operate); the alarm exists so one is ready to attach
 * the moment that target does.
 */
export function addLambdaAlarms(
  scope: Construct,
  fn: NodejsFunction,
  id: string,
  critical: boolean,
): void {
  if (!critical) return;
  new MathExpression({
    expression: "errors + throttles",
    usingMetrics: {
      errors: fn.metricErrors(),
      throttles: fn.metricThrottles(),
    },
  }).createAlarm(scope, `${id}Alarm`, { threshold: 1, evaluationPeriods: 1 });
}
