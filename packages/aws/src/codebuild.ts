import { CodeBuildClient, StartBuildCommand } from "@aws-sdk/client-codebuild";

/** Triggers the narrow, generation-project-only deploy run (ADR 022 — CodeBuild is the runner per ADR 006). */

export function createCodeBuildClient(region: string): CodeBuildClient {
  return new CodeBuildClient({ region });
}

export type CodeBuildFailure = "throttled" | "account-limit-exceeded" | "invalid-input" | "unknown";

export class StartBuildError extends Error {
  constructor(
    message: string,
    public readonly failure: CodeBuildFailure,
  ) {
    super(message);
    this.name = "StartBuildError";
  }
}

function classify(error: unknown): CodeBuildFailure {
  const name = error instanceof Error ? error.name : "";
  if (name === "AccountLimitExceededException") return "account-limit-exceeded";
  if (name === "InvalidInputException") return "invalid-input";
  if (name === "ThrottlingException") return "throttled";
  return "unknown";
}

export interface StartBuildInput {
  projectName: string;
  environmentVariables: Record<string, string>;
}

export interface StartedBuild {
  buildId: string;
}

export async function startBuild(
  client: CodeBuildClient,
  input: StartBuildInput,
): Promise<StartedBuild> {
  try {
    const result = await client.send(
      new StartBuildCommand({
        projectName: input.projectName,
        environmentVariablesOverride: Object.entries(input.environmentVariables).map(
          ([name, value]) => ({ name, value, type: "PLAINTEXT" as const }),
        ),
      }),
    );
    const buildId = result.build?.id;
    if (!buildId) throw new StartBuildError("CodeBuild returned no build id.", "unknown");
    return { buildId };
  } catch (error) {
    if (error instanceof StartBuildError) throw error;
    const message = error instanceof Error ? error.name : "StartBuild failed";
    throw new StartBuildError(message, classify(error));
  }
}
