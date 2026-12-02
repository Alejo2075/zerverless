import { createS3Client, getObjectText } from "@zerverless/aws";
import type { ChangePlanValidationResult } from "@zerverless/domain";
import { createTelemetry } from "@zerverless/observability";

export interface StoreChangePlanValidationResultInput {
  changePlanId: string;
  workspaceId: string;
  s3Bucket: string;
  s3Prefix: string;
  /** Set by the workflow's AssignValidationResultKey state. */
  validationResult: { key: string };
}

export interface StoreChangePlanValidationResultOutput {
  changePlanId: string;
  workspaceId: string;
  validation: ChangePlanValidationResult;
}

/**
 * Runs after the workflow's ValidateBuildTask (a native Step Functions
 * `.sync` CodeBuild task defined in deployment-service-stack.ts) already ran
 * real `npm install`/`tsc --noEmit`/`cdk synth` and wrote its result to S3
 * (report-validation.sh, reused as-is from services/generation/runner —
 * same script, same JSON shape). Reads that report back for the next task
 * to persist onto the ChangePlan.
 */
export function createStoreChangePlanValidationResultHandler(deps: {
  s3: ReturnType<typeof createS3Client>;
}) {
  return async (
    input: StoreChangePlanValidationResultInput,
  ): Promise<StoreChangePlanValidationResultOutput> => {
    let validation: ChangePlanValidationResult;
    try {
      const reportText = await getObjectText(deps.s3, input.s3Bucket, input.validationResult.key);
      validation = JSON.parse(reportText) as ChangePlanValidationResult;
    } catch {
      validation = {
        cdkSynthPassed: false,
        typeCheckPassed: false,
        testsPassed: false,
        messages: ["Validation report was not produced — the validation build may not have completed."],
      };
    }

    return { changePlanId: input.changePlanId, workspaceId: input.workspaceId, validation };
  };
}

createTelemetry("deployment-store-change-plan-validation-result");

export const handler = createStoreChangePlanValidationResultHandler({
  s3: createS3Client(process.env.AWS_REGION ?? "us-east-1"),
});
