import { AssumeRoleCommand, STSClient } from "@aws-sdk/client-sts";

/**
 * Cross-account access to customer accounts (ADR 004/014). Every rule this
 * module exists to enforce is structural rather than advisory:
 *
 * - Sessions default to the STS minimum of 900 seconds.
 * - Nothing here persists, caches, or logs a credential.
 * - `AssumedSession` is never part of any API contract, so credentials have no
 *   path to a browser client.
 */

export const MIN_SESSION_DURATION_SECONDS = 900;

export interface AwsCredentials {
  accessKeyId: string;
  secretAccessKey: string;
  sessionToken: string;
}

export interface AssumedSession {
  credentials: AwsCredentials;
  expiration?: Date;
}

export interface AssumeCustomerRoleInput {
  roleArn: string;
  externalId: string;
  /** Appears in the customer's own CloudTrail — carry the correlation id so they can trace us. */
  sessionName: string;
  region: string;
  durationSeconds?: number;
  /** Credentials to make the call with; omitted means the Lambda's own execution role. */
  credentials?: AwsCredentials;
}

/**
 * What went wrong, in terms the validator can turn into user-facing guidance.
 *
 * `access-denied` deliberately does not distinguish "wrong external ID" from
 * "role does not exist" from "trust policy names a different principal": STS
 * returns AccessDenied for all three when the role lives in another account,
 * and pretending to tell them apart would produce confidently wrong advice.
 */
export type AssumeRoleFailure =
  "access-denied" | "region-disabled" | "invalid-role-arn" | "throttled" | "unknown";

export class AssumeRoleError extends Error {
  constructor(
    message: string,
    public readonly failure: AssumeRoleFailure,
  ) {
    super(message);
    this.name = "AssumeRoleError";
  }
}

export function createStsClient(region: string, credentials?: AwsCredentials): STSClient {
  return new STSClient({ region, credentials });
}

function classify(error: unknown): AssumeRoleFailure {
  const name = error instanceof Error ? error.name : "";
  if (name === "AccessDenied" || name === "AccessDeniedException") return "access-denied";
  if (name === "ValidationError" || name === "InvalidParameterValue") return "invalid-role-arn";
  if (name === "Throttling" || name === "ThrottlingException") return "throttled";
  // STS returns this when the target region is not enabled for the account.
  if (name === "UnrecognizedClientException" || name === "InvalidClientTokenId") {
    return "region-disabled";
  }
  return "unknown";
}

export async function assumeCustomerRole(input: AssumeCustomerRoleInput): Promise<AssumedSession> {
  const client = createStsClient(input.region, input.credentials);
  try {
    const result = await client.send(
      new AssumeRoleCommand({
        RoleArn: input.roleArn,
        ExternalId: input.externalId,
        RoleSessionName: input.sessionName.slice(0, 64),
        DurationSeconds: input.durationSeconds ?? MIN_SESSION_DURATION_SECONDS,
      }),
    );

    const credentials = result.Credentials;
    if (!credentials?.AccessKeyId || !credentials.SecretAccessKey || !credentials.SessionToken) {
      throw new AssumeRoleError("STS returned an incomplete credential set.", "unknown");
    }

    return {
      credentials: {
        accessKeyId: credentials.AccessKeyId,
        secretAccessKey: credentials.SecretAccessKey,
        sessionToken: credentials.SessionToken,
      },
      expiration: credentials.Expiration,
    };
  } catch (error) {
    if (error instanceof AssumeRoleError) throw error;
    // The message is kept but never the request context, which can echo the
    // external ID back in some SDK error shapes.
    const message = error instanceof Error ? error.name : "AssumeRole failed";
    throw new AssumeRoleError(message, classify(error));
  } finally {
    client.destroy();
  }
}

/** `zerverless-<purpose>-<correlationId>`, so a customer's CloudTrail ties back to one request. */
export function buildSessionName(purpose: string, correlationId: string): string {
  return `zerverless-${purpose}-${correlationId}`.replace(/[^\w+=,.@-]/g, "-").slice(0, 64);
}
