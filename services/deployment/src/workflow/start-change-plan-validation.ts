import { randomUUID } from "node:crypto";

import type { SFNClient} from "@aws-sdk/client-sfn";
import { StartExecutionCommand } from "@aws-sdk/client-sfn";
import type { ChangePlan } from "@zerverless/domain";

/**
 * Shared by every entry point that creates a `ChangePlan` in `draft`
 * (Create's deploy trigger, Optimize's correction handoff) — one place that
 * kicks `ChangePlanValidationWorkflow`, so both paths go through identical
 * validation before ever reaching "ready-for-review" (ADR 027).
 */
export async function startChangePlanValidation(sfn: SFNClient, stateMachineArn: string, plan: ChangePlan): Promise<void> {
  await sfn.send(
    new StartExecutionCommand({
      stateMachineArn,
      name: `${plan.id}-${randomUUID().slice(0, 8)}`,
      input: JSON.stringify({
        changePlanId: plan.id,
        workspaceId: plan.workspaceId,
        s3Bucket: plan.s3Bucket,
        s3Prefix: plan.s3Prefix,
      }),
    }),
  );
}
