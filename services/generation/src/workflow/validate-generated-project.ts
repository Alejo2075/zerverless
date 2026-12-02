import { createS3Client, getObjectText } from "@zerverless/aws";
import type { ApplicationSpec, GeneratedFile, GenerationValidationResult } from "@zerverless/domain";
import { createTelemetry } from "@zerverless/observability";

/** One Map branch's result from generate-file-content.ts, without importing the workflow file itself (avoids a circular import through the state machine's own shape). */
interface FileGenerationResult {
  path: string;
  sizeBytes: number;
  error?: string;
}

export interface ValidateGeneratedProjectInput {
  generatedProjectId: string;
  generationSessionId: string;
  workspaceId: string;
  projectId: string;
  environmentName: string;
  spec: ApplicationSpec;
  s3Bucket: string;
  s3Prefix: string;
  fileResults: FileGenerationResult[];
  /** Set by the workflow's AssignValidationResultKey state. */
  validationResult: { key: string };
}

/**
 * Runs after the workflow's `ValidateGeneratedProject` CodeBuild task (a
 * native Step Functions `.sync` task defined in generation-service-stack.ts,
 * no Lambda involved) already ran real `npm install`, `tsc --noEmit`, and
 * `cdk synth` against the generated project and wrote its result to S3
 * (`report-validation.sh`) — supersedes ADR 023's structural-only checks
 * (ADR 026). This step reads that report back, folds in any per-file
 * generation failures from the Map state (ADR 025), and reshapes the raw
 * Map output into the `files` manifest `StoreGeneratedProject` expects.
 */
export interface ValidateGeneratedProjectOutput {
  generatedProjectId: string;
  generationSessionId: string;
  workspaceId: string;
  projectId: string;
  environmentName: string;
  spec: ApplicationSpec;
  s3Bucket: string;
  s3Prefix: string;
  files: GeneratedFile[];
  validation: GenerationValidationResult;
}

export function createValidateGeneratedProjectHandler(deps: { s3: ReturnType<typeof createS3Client> }) {
  return async (input: ValidateGeneratedProjectInput): Promise<ValidateGeneratedProjectOutput> => {
    const files: GeneratedFile[] = [];
    const fileErrors: string[] = [];
    for (const result of input.fileResults) {
      if (result.error) {
        fileErrors.push(`"${result.path}" failed to generate: ${result.error}`);
      } else {
        files.push({ path: result.path, sizeBytes: result.sizeBytes });
      }
    }

    let validation: GenerationValidationResult;
    try {
      const reportText = await getObjectText(
        deps.s3,
        input.s3Bucket,
        input.validationResult.key,
      );
      validation = JSON.parse(reportText) as GenerationValidationResult;
    } catch {
      validation = {
        cdkSynthPassed: false,
        typeCheckPassed: false,
        testsPassed: false,
        messages: ["Validation report was not produced — the validation build may not have completed."],
      };
    }

    if (fileErrors.length > 0) {
      validation = {
        ...validation,
        typeCheckPassed: false,
        testsPassed: false,
        messages: [...fileErrors, ...validation.messages],
      };
    }

    return {
      generatedProjectId: input.generatedProjectId,
      generationSessionId: input.generationSessionId,
      workspaceId: input.workspaceId,
      projectId: input.projectId,
      environmentName: input.environmentName,
      spec: input.spec,
      s3Bucket: input.s3Bucket,
      s3Prefix: input.s3Prefix,
      files,
      validation,
    };
  };
}

createTelemetry("generation-validate-generated-project");

export const handler = createValidateGeneratedProjectHandler({
  s3: createS3Client(process.env.AWS_REGION ?? "us-east-1"),
});
