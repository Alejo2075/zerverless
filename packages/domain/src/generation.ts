/**
 * Phase 6 (Create) domain model — owned by `services/generation` (ADR 007/008).
 *
 * `GenerationDeployment` is deliberately not named `Deployment`: that name is
 * reserved for the full Change Plan-driven entity `services/deployment` will
 * own in Phase 7. This is a narrower, CodeBuild-triggered deploy of a single
 * freshly generated project, not the reviewable Change Plan lifecycle
 * described in docs/product.md/docs/architecture.md (see ADR 022).
 */

export type GenerationSessionStatus =
  | "chatting"
  | "spec-ready"
  | "generating"
  | "generated"
  | "generation-failed";

export type ChatRole = "user" | "assistant";

export interface ChatMessage {
  id: string;
  role: ChatRole;
  content: string;
  createdAt: string;
}

export type ApplicationSpecService =
  | "lambda"
  | "api-gateway"
  | "dynamodb"
  | "sqs"
  | "eventbridge"
  | "cloudwatch"
  | "step-functions"
  | "sns"
  | "s3"
  | "cognito";

export interface ApplicationSpecFeature {
  name: string;
  description: string;
}

export interface ApplicationSpecResource {
  logicalName: string;
  service: ApplicationSpecService;
  purpose: string;
}

export type ApplicationSpecRelationshipKind =
  | "invokes"
  | "triggers"
  | "reads"
  | "writes"
  | "routes-to";

export interface ApplicationSpecRelationship {
  from: string;
  to: string;
  kind: ApplicationSpecRelationshipKind;
}

/**
 * The AI-proposed, chat-agreed design — the "features, resources, and
 * architecture" the UI renders as the conversation progresses. Field shape
 * deliberately echoes the Change Plan vocabulary (docs/product.md) without
 * using that name — this is pre-generation, not a reviewable Change Plan.
 */
export interface ApplicationSpec {
  summary: string;
  features: ApplicationSpecFeature[];
  resources: ApplicationSpecResource[];
  relationships: ApplicationSpecRelationship[];
  /** Informational only — Bedrock usage is billed to the installation's own AWS account; there is no billing gate (ADR 036). */
  estimatedAwsCostImpact: string;
  estimatedUsage: string;
  openQuestions: string[];
  /** Set by the model itself; the UI's "Create everything" gate is exactly `ready === true`. */
  ready: boolean;
}

export interface GenerationSession {
  id: string;
  workspaceId: string;
  projectId: string;
  environmentName: string;
  status: GenerationSessionStatus;
  messages: ChatMessage[];
  currentSpec?: ApplicationSpec;
  generatedProjectId?: string;
  createdAt: string;
  updatedAt: string;
}

export type GeneratedProjectStatus = "generating" | "ready" | "failed";

export interface GeneratedFile {
  path: string;
  sizeBytes: number;
}

export interface GenerationValidationResult {
  cdkSynthPassed: boolean;
  typeCheckPassed: boolean;
  testsPassed: boolean;
  messages: string[];
}

export interface GeneratedProject {
  id: string;
  workspaceId: string;
  projectId: string;
  environmentName: string;
  generationSessionId: string;
  status: GeneratedProjectStatus;
  spec: ApplicationSpec;
  /** Manifest only — file content lives in S3, never inlined here (ADR 024). */
  files: GeneratedFile[];
  s3Bucket: string;
  s3Prefix: string;
  zipS3Key?: string;
  validation: GenerationValidationResult;
  error?: { reason: string; message: string };
  createdAt: string;
  completedAt?: string;
}

export type GenerationDeploymentStatus =
  | "starting"
  | "assuming-role"
  | "installing"
  | "synthesizing"
  | "deploying"
  | "capturing-outputs"
  | "succeeded"
  | "failed";

export interface GenerationDeploymentOutput {
  key: string;
  value: string;
}

/** One CodeBuild-triggered deploy of a `GeneratedProject` (ADR 022 — narrow, not the full Change Plan lifecycle). */
export interface GenerationDeployment {
  id: string;
  workspaceId: string;
  projectId: string;
  environmentName: string;
  generatedProjectId: string;
  awsConnectionId: string;
  status: GenerationDeploymentStatus;
  codeBuildRunId?: string;
  logsUrl?: string;
  outputs: GenerationDeploymentOutput[];
  /** ADR 005's explicit-approval record: the userId who clicked "Deploy". */
  requestedBy: string;
  startedAt: string;
  completedAt?: string;
  error?: { reason: string; message: string };
}

const SAFE_PATH_SEGMENT = /^[A-Za-z0-9._@-]+$/;

/**
 * Generated and corrected file paths come from model output, which a user
 * (or text in customer telemetry) can influence. They become S3 keys, zip
 * entries, and files the CodeBuild runner writes — so only plain relative
 * paths are accepted: no "..", no absolute paths, no backslashes, no empty
 * or dot segments, and a bounded length.
 */
export function isSafeProjectPath(path: string): boolean {
  if (!path || path.length > 200 || path.startsWith("/") || path.includes("\\")) return false;
  const segments = path.split("/");
  return (
    segments.length <= 12 &&
    segments.every((segment) => segment !== "." && segment !== ".." && SAFE_PATH_SEGMENT.test(segment))
  );
}

/** Throws with the offending paths if any is unsafe. */
export function assertSafeProjectPaths(paths: readonly string[]): void {
  const unsafe = paths.filter((path) => !isSafeProjectPath(path));
  if (unsafe.length > 0) {
    throw new Error(`Generated file paths are not allowed: ${unsafe.slice(0, 5).map((p) => JSON.stringify(p)).join(", ")}`);
  }
}
