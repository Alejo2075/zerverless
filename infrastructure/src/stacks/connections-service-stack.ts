import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { CONNECTIONS_SERVICE_WRITE_KEY_PATTERNS } from "@zerverless/aws";
import { Aws, Duration, Stack, type StackProps } from "aws-cdk-lib";
import type { HttpApi } from "aws-cdk-lib/aws-apigatewayv2";
import { HttpMethod } from "aws-cdk-lib/aws-apigatewayv2";
import type { HttpJwtAuthorizer } from "aws-cdk-lib/aws-apigatewayv2-authorizers";
import { HttpLambdaIntegration } from "aws-cdk-lib/aws-apigatewayv2-integrations";
import type { Table } from "aws-cdk-lib/aws-dynamodb";
import type { EventBus } from "aws-cdk-lib/aws-events";
import { AnyPrincipal, Effect, PolicyStatement, Role, ServicePrincipal } from "aws-cdk-lib/aws-iam";
import { Architecture, Runtime, Tracing } from "aws-cdk-lib/aws-lambda";
import { NodejsFunction } from "aws-cdk-lib/aws-lambda-nodejs";
import { BlockPublicAccess, Bucket, BucketEncryption } from "aws-cdk-lib/aws-s3";
import { BucketDeployment, Source } from "aws-cdk-lib/aws-s3-deployment";
import type { Construct } from "constructs";

import type { StageConfig } from "../../config/stage.js";
import { VALIDATE_PRINCIPAL_PREFIX } from "../../customer-templates/aws-connect-stack.js";
import { addLambdaAlarms, createFunctionLogGroup } from "../constructs/lambda-observability.js";

const REPO_ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..", "..", "..");
const HANDLERS_DIR = join(REPO_ROOT, "services", "connections", "src", "handlers");

export interface ConnectionsServiceStackProps extends StackProps {
  config: StageConfig;
  table: Table;
  httpApi: HttpApi;
  authorizer: HttpJwtAuthorizer;
  eventBus: EventBus;
  /** Zerverless's own AWS account, pre-filled into the customer's launch URL. */
  zerverlessAccountId: string;
}

/**
 * The `services/connections` backend's HTTP-API-facing half (ADR 008):
 * AWS-connection CRUD and validation, attached to ApiStack's shared HttpApi.
 * GitHub repository connection was built and then removed from this phase
 * (ADR 016's amendment) — not part of this stack anymore.
 */
export class ConnectionsServiceStack extends Stack {
  constructor(scope: Construct, id: string, props: ConnectionsServiceStackProps) {
    super(scope, id, props);
    const { config, table, httpApi, authorizer, eventBus, zerverlessAccountId } = props;

    /**
     * ADR 014 originally published the customer template behind the old
     * marketing site's CloudFront distribution. That broke the actual launch flow:
     * CloudFormation's quick-create console rejects any `templateURL` that
     * isn't a direct S3 URL matching `https://<bucket>.s3.<region>.amazonaws.com/...`
     * or `https://s3.<region>.amazonaws.com/<bucket>/...` — CloudFront URLs
     * fail with "TemplateURL must be a supported URL" (ADR 014 Amendment 2).
     * A dedicated public bucket, unrelated to the site's private static
     * hosting, is the fix.
     */
    const customerTemplatesBucket = new Bucket(this, "CustomerTemplatesBucket", {
      encryption: BucketEncryption.S3_MANAGED,
      // Public read is the point: this bucket holds nothing but the published,
      // versioned CloudFormation template customers launch in their own
      // accounts (ADR 014) — there is no tenant data here to protect.
      blockPublicAccess: new BlockPublicAccess({
        blockPublicAcls: true,
        ignorePublicAcls: true,
        blockPublicPolicy: false,
        restrictPublicBuckets: false,
      }),
      enforceSSL: true,
      versioned: false,
      removalPolicy: config.ephemeralRemovalPolicy,
      autoDeleteObjects: true,
    });
    customerTemplatesBucket.addToResourcePolicy(
      new PolicyStatement({
        effect: Effect.ALLOW,
        principals: [new AnyPrincipal()],
        actions: ["s3:GetObject"],
        resources: [customerTemplatesBucket.arnForObjects("*")],
      }),
    );
    new BucketDeployment(this, "CustomerTemplatesDeployment", {
      // Same committed file infrastructure/customer-templates/generate.ts
      // writes — one source of truth, still reviewable as a git diff.
      sources: [Source.asset(join(REPO_ROOT, "infrastructure", "customer-templates", "published"))],
      destinationBucket: customerTemplatesBucket,
      destinationKeyPrefix: "templates",
    });
    const templateBaseUrl = `https://${customerTemplatesBucket.bucketName}.s3.${Stack.of(this).region}.amazonaws.com`;

    const baseEnvironment = {
      TABLE_NAME: table.tableName,
      GSI1_NAME: "GSI1",
      EVENT_BUS_NAME: eventBus.eventBusName,
      ZERVERLESS_ACCOUNT_ID: zerverlessAccountId,
      ZERVERLESS_STAGE: config.stage,
      TEMPLATE_BASE_URL: templateBaseUrl,
    };

    const createFunction = (
      name: string,
      entryFile: string,
      overrides: { role?: Role; environment?: Record<string, string>; critical?: boolean } = {},
    ): NodejsFunction => {
      const fn = new NodejsFunction(this, name, {
        entry: join(HANDLERS_DIR, entryFile),
        handler: "handler",
        runtime: Runtime.NODEJS_22_X,
        architecture: Architecture.ARM_64,
        memorySize: 256,
        timeout: Duration.seconds(25), // under API Gateway's 30s integration cap — validate makes several sequential external calls
        tracing: Tracing.ACTIVE,
        logGroup: createFunctionLogGroup(this, name, config),
        environment: overrides.environment ?? baseEnvironment,
        role: overrides.role,
        // Same bundling settings as identity-service-stack.ts, and the same
        // reasons: NODEJS_22_X dropped the bundled AWS SDK v3, and ESM output
        // crashes at cold start on a transitive require("node:https") inside
        // the bundled SDK — see that stack's doc comment for the full story.
        bundling: {
          externalModules: [],
          minify: true,
          sourceMap: true,
          sourcesContent: false,
          target: "node22",
        },
      });
      addLambdaAlarms(this, fn, name, overrides.critical ?? false);
      return fn;
    };

    const readTableStatement = new PolicyStatement({
      effect: Effect.ALLOW,
      actions: ["dynamodb:GetItem", "dynamodb:Query"],
      resources: [table.tableArn, `${table.tableArn}/index/*`],
    });

    // Static, per-service entity-type write restriction (ADR 007/010) — mirrors
    // identity-service-stack.ts exactly, restricted to this service's own
    // three entity types.
    const writeTableStatement = new PolicyStatement({
      effect: Effect.ALLOW,
      actions: ["dynamodb:PutItem", "dynamodb:UpdateItem", "dynamodb:DeleteItem"],
      resources: [table.tableArn],
      conditions: {
        "ForAllValues:StringLike": {
          "dynamodb:LeadingKeys": [...CONNECTIONS_SERVICE_WRITE_KEY_PATTERNS],
        },
      },
    });

    const grantTableAccess = (fn: NodejsFunction): void => {
      fn.addToRolePolicy(readTableStatement);
      fn.addToRolePolicy(writeTableStatement);
    };

    // --- AWS connection HTTP routes (behind the shared JWT authorizer) ---
    // Every handler below except ValidateAwsConnectionFunction only ever
    // touches DynamoDB — none of them assumes a customer role, so none of
    // them gets a role-name prefix from ADR 014.

    const createAwsConnection = createFunction(
      "CreateAwsConnectionFunction",
      "create-aws-connection.ts",
    );
    grantTableAccess(createAwsConnection);

    const listAwsConnections = createFunction(
      "ListAwsConnectionsFunction",
      "list-aws-connections.ts",
    );
    grantTableAccess(listAwsConnections);

    const getAwsConnection = createFunction("GetAwsConnectionFunction", "get-aws-connection.ts");
    grantTableAccess(getAwsConnection);

    const updateAwsConnection = createFunction(
      "UpdateAwsConnectionFunction",
      "update-aws-connection.ts",
    );
    grantTableAccess(updateAwsConnection);

    const deleteAwsConnection = createFunction(
      "DeleteAwsConnectionFunction",
      "delete-aws-connection.ts",
    );
    grantTableAccess(deleteAwsConnection);

    /**
     * The one Lambda in the entire product trusted by both customer roles
     * (ADR 014 Amendment) — connection validation has to test the read role,
     * the deployment role, and that a read session cannot reach the
     * deployment role. Every other Lambda here, and every operational Lambda
     * in later phases, gets exactly one of CONNECT/DEPLOY, never both.
     *
     * The role name is fixed (not CDK-generated) because it's the literal
     * string the customer's trust policy matches by prefix — a generated name
     * would break every existing customer connection on the next deploy.
     */
    const validateRole = new Role(this, "ValidateAwsConnectionRole", {
      roleName: `${VALIDATE_PRINCIPAL_PREFIX}-${config.stage}-conn`,
      assumedBy: new ServicePrincipal("lambda.amazonaws.com"),
    });
    validateRole.addToPolicy(
      new PolicyStatement({
        effect: Effect.ALLOW,
        actions: ["sts:AssumeRole"],
        // Account is wildcarded because the target is the *customer's*
        // account, unknown at synth time — sts:AssumeRole does support
        // resource-level permissions, this isn't an unscoped fallback; the
        // role-name half of the ARN is fixed to exactly the two role names
        // the customer template creates.
        resources: [
          `arn:${Aws.PARTITION}:iam::*:role/ZerverlessReadRole-*`,
          `arn:${Aws.PARTITION}:iam::*:role/ZerverlessDeploymentRole-*`,
        ],
      }),
    );
    validateRole.addToPolicy(
      new PolicyStatement({
        effect: Effect.ALLOW,
        actions: ["logs:CreateLogGroup", "logs:CreateLogStream", "logs:PutLogEvents"],
        resources: ["*"], // no resource-level support for these three actions
      }),
    );

    // Critical: the one Lambda trusted by both customer roles (see doc
    // comment above) — a silent failure here means broken connection
    // validation with no visible signal.
    const validateAwsConnection = createFunction(
      "ValidateAwsConnectionFunction",
      "validate-aws-connection.ts",
      { role: validateRole, critical: true },
    );
    grantTableAccess(validateAwsConnection);
    eventBus.grantPutEventsTo(validateAwsConnection);

    const authorizedRoutes: [string, HttpMethod, NodejsFunction][] = [
      ["/workspaces/{workspaceId}/aws-connections", HttpMethod.POST, createAwsConnection],
      ["/workspaces/{workspaceId}/aws-connections", HttpMethod.GET, listAwsConnections],
      [
        "/workspaces/{workspaceId}/aws-connections/{connectionId}",
        HttpMethod.GET,
        getAwsConnection,
      ],
      [
        "/workspaces/{workspaceId}/aws-connections/{connectionId}",
        HttpMethod.PUT,
        updateAwsConnection,
      ],
      [
        "/workspaces/{workspaceId}/aws-connections/{connectionId}",
        HttpMethod.DELETE,
        deleteAwsConnection,
      ],
      [
        "/workspaces/{workspaceId}/aws-connections/{connectionId}/validate",
        HttpMethod.POST,
        validateAwsConnection,
      ],
    ];

    for (const [path, method, fn] of authorizedRoutes) {
      httpApi.addRoutes({
        path,
        methods: [method],
        integration: new HttpLambdaIntegration(`${fn.node.id}Integration`, fn),
        authorizer,
      });
    }
  }
}
