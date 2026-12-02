import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { POST_CONFIRMATION_WRITE_KEY_PATTERNS } from "@zerverless/aws";
import { Duration, Stack, type StackProps } from "aws-cdk-lib";
import type { ICertificate } from "aws-cdk-lib/aws-certificatemanager";
import {
  AccountRecovery,
  Mfa,
  OAuthScope,
  UserPool,
  UserPoolClient,
  UserPoolClientIdentityProvider,
  type UserPoolDomain,
  UserPoolOperation,
} from "aws-cdk-lib/aws-cognito";
import type { Table } from "aws-cdk-lib/aws-dynamodb";
import { Effect, PolicyStatement } from "aws-cdk-lib/aws-iam";
import { Architecture, Runtime, Tracing } from "aws-cdk-lib/aws-lambda";
import { NodejsFunction } from "aws-cdk-lib/aws-lambda-nodejs";
import { ARecord, RecordTarget, type IHostedZone } from "aws-cdk-lib/aws-route53";
import { UserPoolDomainTarget } from "aws-cdk-lib/aws-route53-targets";
import { StringParameter } from "aws-cdk-lib/aws-ssm";
import type { Construct } from "constructs";

import type { StageConfig } from "../../config/stage.js";
import { addLambdaAlarms, createFunctionLogGroup } from "../constructs/lambda-observability.js";

const REPO_ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..", "..", "..");
const HANDLERS_DIR = join(REPO_ROOT, "services", "identity", "src", "handlers");

export interface IdentityStackProps extends StackProps {
  config: StageConfig;
  /**
   * Only the PostConfirmation trigger writes to the table (creating the
   * domain User record) — passed in so this stack can grant it narrowly,
   * without services/identity's other Lambdas needing to live here too.
   */
  table: Table;
  /** apps/platform's URL (PlatformStack) — the OAuth callback and logout target. */
  platformUrl: string;
  /** Only provided when `config.domain` is set (DnsStack). */
  hostedZone?: IHostedZone;
  certificate?: ICertificate;
}

/**
 * Cognito as identity provider, per ADR 011: email/password only, sign-in
 * happens on Cognito's own Hosted UI (no custom form, no Google/GitHub —
 * see ADR 011 for why ADR 009's three-method design was dropped). The
 * PostConfirmation trigger is defined and attached *in this stack*, not in
 * identity-service-stack.ts: `UserPool.addTrigger()` mutates the User Pool's
 * own CloudFormation resource to reference the trigger's Lambda ARN, which —
 * combined with that Lambda needing the User Pool's id back — would create a
 * cyclic stack dependency if split across two stacks. identity-service-
 * stack.ts still owns everything HTTP-API-facing (workspace/project CRUD),
 * which only ever reads from this stack's outputs, so no cycle exists there.
 */
export class IdentityStack extends Stack {
  public readonly userPool: UserPool;
  public readonly userPoolClient: UserPoolClient;
  /** The Hosted UI's base URL, e.g. https://auth.example.com — written into apps/platform's config.json. */
  public readonly hostedUiBaseUrl: string;

  constructor(scope: Construct, id: string, props: IdentityStackProps) {
    super(scope, id, props);
    const { config, table, platformUrl, hostedZone, certificate } = props;

    this.userPool = new UserPool(this, "UserPool", {
      userPoolName: `zerverless-users-${config.stage}`,
      selfSignUpEnabled: true,
      signInAliases: { email: true },
      autoVerify: { email: true },
      // A changed email stays pending (and the old one stays active) until
      // the new one is verified, so a user can't present someone else's
      // address — e.g. to claim their workspace invitation.
      keepOriginal: { email: true },
      standardAttributes: {
        email: { required: true, mutable: true },
        fullname: { required: false, mutable: true },
      },
      passwordPolicy: {
        minLength: 12,
        requireLowercase: true,
        requireUppercase: true,
        requireDigits: true,
        requireSymbols: true,
        tempPasswordValidity: Duration.days(3),
      },
      mfa: Mfa.OPTIONAL,
      mfaSecondFactor: { otp: true, sms: false },
      accountRecovery: AccountRecovery.EMAIL_ONLY,
      removalPolicy: config.statefulRemovalPolicy,
    });

    // The real, user-facing sign-in page (ADR 011). Custom domain
    // (auth.<zone>) when one is configured; otherwise a Cognito prefix
    // domain, which must be globally unique per region (config.authDomainPrefix).
    const { domain } = config;
    let userPoolDomain: UserPoolDomain;
    if (domain && hostedZone && certificate) {
      const authDomainName = `${domain.authSubdomain}.${domain.zoneName}`;
      userPoolDomain = this.userPool.addDomain("HostedUiDomain", {
        customDomain: { domainName: authDomainName, certificate },
      });
      new ARecord(this, "AuthDomainAliasRecord", {
        zone: hostedZone,
        recordName: domain.authSubdomain,
        target: RecordTarget.fromAlias(new UserPoolDomainTarget(userPoolDomain)),
      });
    } else {
      userPoolDomain = this.userPool.addDomain("HostedUiDomain", {
        cognitoDomain: { domainPrefix: config.authDomainPrefix },
      });
    }

    this.userPoolClient = new UserPoolClient(this, "WebClient", {
      userPool: this.userPool,
      userPoolClientName: `zerverless-web-${config.stage}`,
      generateSecret: false,
      // Hosted UI's own login form still uses SRP internally; CUSTOM_AUTH is
      // gone along with the GitHub bridge that was its only consumer.
      authFlows: { userSrp: true },
      oAuth: {
        flows: { authorizationCodeGrant: true },
        scopes: [OAuthScope.OPENID, OAuthScope.EMAIL, OAuthScope.PROFILE],
        callbackUrls: [platformUrl, ...config.localDevOrigins].map((origin) => `${origin}/auth/callback`),
        logoutUrls: [platformUrl, ...config.localDevOrigins],
      },
      supportedIdentityProviders: [UserPoolClientIdentityProvider.COGNITO],
      preventUserExistenceErrors: true,
    });

    new StringParameter(this, "UserPoolIdParameter", {
      parameterName: `/zerverless/${config.stage}/identity/user-pool-id`,
      stringValue: this.userPool.userPoolId,
    });

    new StringParameter(this, "UserPoolClientIdParameter", {
      parameterName: `/zerverless/${config.stage}/identity/user-pool-client-id`,
      stringValue: this.userPoolClient.userPoolClientId,
    });

    this.hostedUiBaseUrl = userPoolDomain.baseUrl();

    new StringParameter(this, "HostedUiDomainParameter", {
      parameterName: `/zerverless/${config.stage}/identity/hosted-ui-domain`,
      stringValue: this.hostedUiBaseUrl,
    });

    // --- PostConfirmation trigger — defined here, not in
    // identity-service-stack.ts, per this stack's doc comment above. ---

    const postConfirmation = new NodejsFunction(this, "PostConfirmationFunction", {
      entry: join(HANDLERS_DIR, "post-confirmation.ts"),
      handler: "handler",
      runtime: Runtime.NODEJS_22_X,
      architecture: Architecture.ARM_64,
      memorySize: 256,
      timeout: Duration.seconds(10),
      tracing: Tracing.ACTIVE,
      logGroup: createFunctionLogGroup(this, "PostConfirmationFunction", config),
      environment: {
        TABLE_NAME: table.tableName,
        GSI1_NAME: "GSI1",
      },
      // See identity-service-stack.ts's createFunction: cdk.json's
      // sdkV3ExcludeSmithyPackages flag assumes the runtime provides
      // @aws-sdk/*/@smithy/*, which NODEJS_22_X does not — bundle it.
      // CJS output (the default — do not set format: ESM): the bundled
      // @aws-sdk/* tree pulls in a transitive CJS dependency that calls
      // require("node:https"), which crashes at cold start under ESM
      // ("Dynamic require of 'node:https' is not supported") since ESM has
      // no global require. Confirmed in prod logs after a bad deploy.
      bundling: {
        externalModules: [],
        minify: true,
        sourceMap: true,
        sourcesContent: false,
        target: "node22",
      },
    });
    postConfirmation.addToRolePolicy(
      new PolicyStatement({
        effect: Effect.ALLOW,
        actions: ["dynamodb:PutItem"],
        resources: [table.tableArn],
        // Matches ADR 010's static per-service restriction — PostConfirmation
        // only ever creates USER#*, WORKSPACE#*#MEMBERSHIP, and
        // WORKSPACE#*#INVITATION items (the last two only when auto-accepting
        // a pending invitation for the newly-confirmed email — see
        // post-confirmation.ts). dynamodb:LeadingKeys is a multivalued
        // condition key even for single-item actions — AWS requires the
        // ForAllValues set operator, or the condition never matches
        // (confirmed via IAM policy simulation and a live
        // AccessDeniedException in prod without it).
        conditions: {
          "ForAllValues:StringLike": { "dynamodb:LeadingKeys": [...POST_CONFIRMATION_WRITE_KEY_PATTERNS] },
        },
      }),
    );
    // Read access for the pending-invitation-by-email GSI1 lookup
    // (findPendingByEmail) — PutItem alone isn't enough once this trigger
    // also needs to look invitations up, not just write the User record.
    postConfirmation.addToRolePolicy(
      new PolicyStatement({
        effect: Effect.ALLOW,
        actions: ["dynamodb:GetItem", "dynamodb:Query"],
        resources: [table.tableArn, `${table.tableArn}/index/*`],
      }),
    );
    // Critical: a silent failure here leaves a user signed up with no
    // workspace, and nothing else in the product would surface that.
    addLambdaAlarms(this, postConfirmation, "PostConfirmationFunction", true);

    this.userPool.addTrigger(UserPoolOperation.POST_CONFIRMATION, postConfirmation);

    // --- PreSignUp trigger: the self-hosted sign-up gate (ADR 036). Same
    // reason as PostConfirmation for living in this stack. ---
    const preSignUp = new NodejsFunction(this, "PreSignUpFunction", {
      entry: join(HANDLERS_DIR, "pre-sign-up.ts"),
      handler: "handler",
      runtime: Runtime.NODEJS_22_X,
      architecture: Architecture.ARM_64,
      memorySize: 256,
      timeout: Duration.seconds(5),
      tracing: Tracing.ACTIVE,
      logGroup: createFunctionLogGroup(this, "PreSignUpFunction", config),
      environment: {
        TABLE_NAME: table.tableName,
        GSI1_NAME: "GSI1",
        SIGN_UP_MODE: config.signUp.mode,
        ADMIN_EMAILS: config.signUp.adminEmails.join(","),
        ALLOWED_EMAIL_DOMAINS: config.signUp.allowedEmailDomains.join(","),
      },
      // Same bundling rationale as PostConfirmationFunction above.
      bundling: {
        externalModules: [],
        minify: true,
        sourceMap: true,
        sourcesContent: false,
        target: "node22",
      },
    });
    // Read-only: it only looks up pending invitations by email (GSI1).
    preSignUp.addToRolePolicy(
      new PolicyStatement({
        effect: Effect.ALLOW,
        actions: ["dynamodb:Query"],
        resources: [`${table.tableArn}/index/GSI1`],
      }),
    );
    // Critical: a broken gate blocks every new user from signing up.
    addLambdaAlarms(this, preSignUp, "PreSignUpFunction", true);

    this.userPool.addTrigger(UserPoolOperation.PRE_SIGN_UP, preSignUp);
  }
}
