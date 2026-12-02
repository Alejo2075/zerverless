/**
 * Normalized serverless resource and relationship model (ADR 017). Nothing in
 * this package depends on the AWS SDK or on raw provider responses — a
 * collector in `@zerverless/aws` maps its service's raw output into these
 * shapes before anything downstream (relationship inference, drift
 * comparison, later Optimize checks) ever touches it.
 */

/** The ten AWS services Discovery supports (docs/architecture.md — Discovery Architecture). */
export type SupportedResourceService =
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

/**
 * `associated` once its account+region matches a tracked `Environment`,
 * `unassociated` otherwise. Unassociated resources are still collected and
 * stored — never dropped — and shown separately in the UI.
 */
export type ResourceAssociationStatus = "associated" | "unassociated";

export interface WorkloadResource {
  /** Zerverless-assigned, stable across discovery runs for the same ARN. */
  id: string;
  arn: string;
  service: SupportedResourceService;
  /** Service-specific resource type, e.g. "function", "queue", "table", "rest-api". */
  type: string;
  name: string;
  region: string;
  accountId: string;
  tags: Record<string, string>;
  /** Normalized, service-specific subset — never the raw SDK response. */
  configuration: Record<string, unknown>;
  associationStatus: ResourceAssociationStatus;
  /** Set when `associationStatus` is "associated". */
  projectId?: string;
  environmentName?: string;
  /**
   * The CloudFormation stack that owns this resource, when it's managed by
   * one — a secondary, within-app organizational level (ADR 002/008: one
   * stack is one independently deployable unit). Absent for resources
   * CloudFormation doesn't manage.
   */
  stackName?: string;
  /**
   * The application this resource belongs to, derived from a `Project`-like
   * resource tag (ADR 020) — the primary grouping key for "workload." Not
   * derived from the relationship graph: two products can share
   * infrastructure (or infer zero relationships between real parts of the
   * same product, e.g. a Lambda's IAM-granted access to a DynamoDB table,
   * which no collector currently infers) without that changing which
   * product they belong to. Absent when no resource tag matches a known
   * app-identifying key.
   */
  appName?: string;
}

export type RelationshipKind = "invokes" | "triggers" | "reads" | "writes" | "routes-to";

export interface ResourceRelationship {
  fromResourceId: string;
  toResourceId: string;
  kind: RelationshipKind;
}
