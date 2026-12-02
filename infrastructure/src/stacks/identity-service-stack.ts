import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { IDENTITY_SERVICE_WRITE_KEY_PATTERNS } from "@zerverless/aws";
import { Arn, Duration, Stack, type StackProps } from "aws-cdk-lib";
import type { HttpApi } from "aws-cdk-lib/aws-apigatewayv2";
import { HttpMethod } from "aws-cdk-lib/aws-apigatewayv2";
import type { HttpJwtAuthorizer } from "aws-cdk-lib/aws-apigatewayv2-authorizers";
import { HttpLambdaIntegration } from "aws-cdk-lib/aws-apigatewayv2-integrations";
import type { UserPool, UserPoolClient } from "aws-cdk-lib/aws-cognito";
import type { Table } from "aws-cdk-lib/aws-dynamodb";
import type { EventBus } from "aws-cdk-lib/aws-events";
import { Effect, PolicyStatement } from "aws-cdk-lib/aws-iam";
import { Architecture, Runtime, Tracing } from "aws-cdk-lib/aws-lambda";
import { NodejsFunction } from "aws-cdk-lib/aws-lambda-nodejs";
import { CnameRecord, type IHostedZone } from "aws-cdk-lib/aws-route53";
import { EmailIdentity, Identity } from "aws-cdk-lib/aws-ses";
import type { Construct } from "constructs";

import type { StageConfig } from "../../config/stage.js";
import { addLambdaAlarms, createFunctionLogGroup } from "../constructs/lambda-observability.js";

const REPO_ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..", "..", "..");
const HANDLERS_DIR = join(REPO_ROOT, "services", "identity", "src", "handlers");

export interface IdentityServiceStackProps extends StackProps {
  config: StageConfig;
  table: Table;
  userPool: UserPool;
  userPoolClient: UserPoolClient;
  httpApi: HttpApi;
  authorizer: HttpJwtAuthorizer;
  eventBus: EventBus;
  /** apps/platform's URL — the invitation-acceptance link points here. */
  platformUrl: string;
  /** Only provided when `config.domain` is set — used for "domain" email identities. */
  hostedZone?: IHostedZone;
}

/**
 * The `services/identity` backend's HTTP-API-facing half (ADR 008):
 * workspace/project CRUD routes, attached to ApiStack's shared HttpApi. Sign-in
 * itself has no route here at all (ADR 011 — Cognito's Hosted UI handles it
 * directly). The PostConfirmation Cognito trigger lives in identity-stack.ts
 * instead — see that stack's doc comment for why it can't live here without
 * creating a circular stack dependency.
 */
export class IdentityServiceStack extends Stack {
  constructor(scope: Construct, id: string, props: IdentityServiceStackProps) {
    super(scope, id, props);
    const { config, table, userPool, userPoolClient, httpApi, authorizer, eventBus, platformUrl, hostedZone } =
      props;

    const baseEnvironment = {
      TABLE_NAME: table.tableName,
      GSI1_NAME: "GSI1",
      EVENT_BUS_NAME: eventBus.eventBusName,
      USER_POOL_ID: userPool.userPoolId,
      USER_POOL_CLIENT_ID: userPoolClient.userPoolClientId,
      PLATFORM_URL: platformUrl,
      // Empty when config.email is unset: invitations are created but not emailed.
      EMAIL_FROM_ADDRESS: config.email?.fromAddress ?? "",
    };

    const createFunction = (
      name: string,
      entryFile: string,
      critical = false,
    ): NodejsFunction => {
      const fn = new NodejsFunction(this, name, {
        entry: join(HANDLERS_DIR, entryFile),
        handler: "handler",
        runtime: Runtime.NODEJS_22_X,
        architecture: Architecture.ARM_64,
        memorySize: 256,
        timeout: Duration.seconds(10),
        tracing: Tracing.ACTIVE,
        logGroup: createFunctionLogGroup(this, name, config),
        environment: baseEnvironment,
        // cdk.json's sdkV3ExcludeSmithyPackages flag externalizes @aws-sdk/*
        // and @smithy/* on the assumption the runtime provides them — true
        // for Node 18.x/20.x, false for NODEJS_22_X (Lambda dropped the
        // bundled AWS SDK v3), which crashed every handler here at cold
        // start with Runtime.ImportModuleError. Bundle the SDK ourselves.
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
      addLambdaAlarms(this, fn, name, critical);
      return fn;
    };

    const readTableStatement = new PolicyStatement({
      effect: Effect.ALLOW,
      actions: ["dynamodb:GetItem", "dynamodb:Query"],
      resources: [table.tableArn, `${table.tableArn}/index/*`],
    });

    // Static, per-service entity-type write restriction (ADR 007/010) — this
    // role can only ever write User/Workspace/Membership/Project/Environment
    // items, never another service's entity type. dynamodb:LeadingKeys is a
    // multivalued condition key even for single-item actions — AWS requires
    // the ForAllValues set operator, or the condition never matches
    // (confirmed via IAM policy simulation and a live AccessDeniedException
    // in prod without it).
    const writeTableStatement = new PolicyStatement({
      effect: Effect.ALLOW,
      actions: ["dynamodb:PutItem", "dynamodb:UpdateItem", "dynamodb:DeleteItem"],
      resources: [table.tableArn],
      conditions: {
        "ForAllValues:StringLike": {
          "dynamodb:LeadingKeys": [...IDENTITY_SERVICE_WRITE_KEY_PATTERNS],
        },
      },
    });

    const grantTableAccess = (fn: NodejsFunction): void => {
      fn.addToRolePolicy(readTableStatement);
      fn.addToRolePolicy(writeTableStatement);
    };

    // --- Workspace / project HTTP routes (behind the shared JWT authorizer) ---

    // Critical: the one write every onboarding flow depends on.
    const createWorkspace = createFunction("CreateWorkspaceFunction", "create-workspace.ts", true);
    grantTableAccess(createWorkspace);
    eventBus.grantPutEventsTo(createWorkspace);

    const listWorkspaces = createFunction("ListWorkspacesFunction", "list-workspaces.ts");
    grantTableAccess(listWorkspaces);

    const updateWorkspace = createFunction("UpdateWorkspaceFunction", "update-workspace.ts");
    grantTableAccess(updateWorkspace);

    const deleteWorkspace = createFunction("DeleteWorkspaceFunction", "delete-workspace.ts");
    grantTableAccess(deleteWorkspace);

    // --- Members ---

    const listMembers = createFunction("ListMembersFunction", "list-members.ts");
    grantTableAccess(listMembers);

    const updateMemberRole = createFunction("UpdateMemberRoleFunction", "update-member-role.ts");
    grantTableAccess(updateMemberRole);

    const removeMember = createFunction("RemoveMemberFunction", "remove-member.ts");
    grantTableAccess(removeMember);

    // --- Invitations (ADR-free UX decision: pending invites work even for
    // an email with no Zerverless account yet, replacing the Phase 3
    // "register first" simplification) ---

    const createInvitation = createFunction("CreateInvitationFunction", "create-invitation.ts");
    grantTableAccess(createInvitation);
    this.grantInvitationEmail(createInvitation, config, hostedZone);

    const listInvitations = createFunction("ListInvitationsFunction", "list-invitations.ts");
    grantTableAccess(listInvitations);

    const revokeInvitation = createFunction("RevokeInvitationFunction", "revoke-invitation.ts");
    grantTableAccess(revokeInvitation);

    const acceptInvitation = createFunction("AcceptInvitationFunction", "accept-invitation.ts");
    grantTableAccess(acceptInvitation);

    const createProject = createFunction("CreateProjectFunction", "create-project.ts");
    grantTableAccess(createProject);

    const listProjects = createFunction("ListProjectsFunction", "list-projects.ts");
    grantTableAccess(listProjects);

    const getProject = createFunction("GetProjectFunction", "get-project.ts");
    grantTableAccess(getProject);

    // Reads services/connections' AwsConnection entity directly (ADR 007
    // allows any service to read any entity) and writes Environment, which
    // this service owns — see assign-environment-account.ts's doc comment for
    // why this route lives here and not on services/connections.
    // Critical: wires a customer's real AWS account/environment — a security
    // and billing boundary, not just another CRUD route.
    const assignEnvironmentAccount = createFunction(
      "AssignEnvironmentAccountFunction",
      "assign-environment-account.ts",
      true,
    );
    grantTableAccess(assignEnvironmentAccount);

    const authorizedRoutes: [string, HttpMethod, NodejsFunction][] = [
      ["/workspaces", HttpMethod.POST, createWorkspace],
      ["/workspaces", HttpMethod.GET, listWorkspaces],
      ["/workspaces/{workspaceId}", HttpMethod.PATCH, updateWorkspace],
      ["/workspaces/{workspaceId}", HttpMethod.DELETE, deleteWorkspace],
      ["/workspaces/{workspaceId}/members", HttpMethod.GET, listMembers],
      ["/workspaces/{workspaceId}/members/{userId}/role", HttpMethod.POST, updateMemberRole],
      ["/workspaces/{workspaceId}/members/{userId}", HttpMethod.DELETE, removeMember],
      ["/workspaces/{workspaceId}/invitations", HttpMethod.POST, createInvitation],
      ["/workspaces/{workspaceId}/invitations", HttpMethod.GET, listInvitations],
      ["/workspaces/{workspaceId}/invitations/{invitationId}/revoke", HttpMethod.POST, revokeInvitation],
      ["/workspaces/{workspaceId}/invitations/{invitationId}/accept", HttpMethod.POST, acceptInvitation],
      ["/workspaces/{workspaceId}/projects", HttpMethod.POST, createProject],
      ["/workspaces/{workspaceId}/projects", HttpMethod.GET, listProjects],
      ["/workspaces/{workspaceId}/projects/{projectId}", HttpMethod.GET, getProject],
      [
        "/workspaces/{workspaceId}/projects/{projectId}/environments/{environmentName}/aws-account",
        HttpMethod.PUT,
        assignEnvironmentAccount,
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

  /**
   * Optional invitation emails (ADR 036). Scoped to the one SES identity — no
   * wildcard SES resource.
   */
  private grantInvitationEmail(fn: NodejsFunction, config: StageConfig, hostedZone?: IHostedZone) {
    const { email, domain } = config;
    if (!email) return;

    if (email.identity === "existing") {
      const identityName = email.fromAddress.split("@")[1] ?? email.fromAddress;
      fn.addToRolePolicy(
        new PolicyStatement({
          effect: Effect.ALLOW,
          actions: ["ses:SendEmail", "ses:SendRawEmail"],
          resources: [email.fromAddress, identityName].map((resourceName) =>
            Arn.format({ service: "ses", resource: "identity", resourceName }, this),
          ),
        }),
      );
      return;
    }

    const useDomain = email.identity === "domain" && domain && hostedZone;
    const identity = new EmailIdentity(this, "InvitationEmailIdentity", {
      identity: useDomain ? Identity.domain(domain.zoneName) : Identity.email(email.fromAddress),
    });
    if (useDomain) {
      identity.dkimRecords.forEach((record, index) => {
        new CnameRecord(this, `InvitationDkimRecord${index}`, {
          zone: hostedZone,
          recordName: record.name,
          domainName: record.value,
        });
      });
    }
    identity.grantSendEmail(fn);
  }
}
