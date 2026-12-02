import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { DISCOVERY_SERVICE_WRITE_KEY_PATTERNS, SUPPORTED_DISCOVERY_SERVICES } from "@zerverless/aws";
import { Aws, Duration, Stack, type StackProps } from "aws-cdk-lib";
import type { HttpApi } from "aws-cdk-lib/aws-apigatewayv2";
import { HttpMethod } from "aws-cdk-lib/aws-apigatewayv2";
import type { HttpJwtAuthorizer } from "aws-cdk-lib/aws-apigatewayv2-authorizers";
import { HttpLambdaIntegration } from "aws-cdk-lib/aws-apigatewayv2-integrations";
import type { Table } from "aws-cdk-lib/aws-dynamodb";
import type { EventBus } from "aws-cdk-lib/aws-events";
import { Effect, PolicyStatement, Role, ServicePrincipal } from "aws-cdk-lib/aws-iam";
import { Architecture, Runtime, Tracing } from "aws-cdk-lib/aws-lambda";
import { NodejsFunction } from "aws-cdk-lib/aws-lambda-nodejs";
import * as sfn from "aws-cdk-lib/aws-stepfunctions";
import * as tasks from "aws-cdk-lib/aws-stepfunctions-tasks";
import type { Construct } from "constructs";

import type { StageConfig } from "../../config/stage.js";
import { CONNECT_PRINCIPAL_PREFIX } from "../../customer-templates/aws-connect-stack.js";
import { addLambdaAlarms, createFunctionLogGroup } from "../constructs/lambda-observability.js";

const REPO_ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..", "..", "..");
const HANDLERS_DIR = join(REPO_ROOT, "services", "discovery", "src", "handlers");
const WORKFLOW_DIR = join(REPO_ROOT, "services", "discovery", "src", "workflow");

export interface DiscoveryServiceStackProps extends StackProps {
  config: StageConfig;
  table: Table;
  httpApi: HttpApi;
  authorizer: HttpJwtAuthorizer;
  eventBus: EventBus;
}

/**
 * The `services/discovery` backend (ADR 008, Phase 5 — Discover): the
 * `DiscoveryWorkflow` state machine (ADR 018) plus the HTTP API that starts
 * and reads it. Follows `ConnectionsServiceStack`'s shape for the HTTP half.
 */
export class DiscoveryServiceStack extends Stack {
  constructor(scope: Construct, id: string, props: DiscoveryServiceStackProps) {
    super(scope, id, props);
    const { config, table, httpApi, authorizer, eventBus } = props;

    // DISCOVERY_WORKFLOW_ARN deliberately isn't here: the state machine
    // already depends on every workflow task Lambda (it invokes them), so
    // setting an env var that references the state machine's own ARN back on
    // those same functions would create a circular CloudFormation dependency.
    // Only StartDiscoveryFunction gets it, via addEnvironment below, once the
    // state machine exists.
    const baseEnvironment: Record<string, string> = {
      TABLE_NAME: table.tableName,
      GSI1_NAME: "GSI1",
      EVENT_BUS_NAME: eventBus.eventBusName,
    };

    const createFunction = (
      dir: string,
      name: string,
      entryFile: string,
      overrides: { role?: Role; timeoutSeconds?: number; critical?: boolean } = {},
    ): NodejsFunction => {
      const fn = new NodejsFunction(this, name, {
        entry: join(dir, entryFile),
        handler: "handler",
        runtime: Runtime.NODEJS_22_X,
        architecture: Architecture.ARM_64,
        memorySize: 256,
        timeout: Duration.seconds(overrides.timeoutSeconds ?? 25),
        tracing: Tracing.ACTIVE,
        logGroup: createFunctionLogGroup(this, name, config),
        environment: baseEnvironment,
        role: overrides.role,
        // Same bundling settings as connections-service-stack.ts and the same
        // reasons (NODEJS_22_X dropped the bundled AWS SDK v3; ESM output
        // crashes at cold start on a bundled transitive require("node:https")).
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

    // Static, per-service entity-type write restriction (ADR 007/010) —
    // mirrors connections-service-stack.ts, restricted to this service's own
    // three entity types.
    const writeTableStatement = new PolicyStatement({
      effect: Effect.ALLOW,
      actions: ["dynamodb:PutItem", "dynamodb:UpdateItem", "dynamodb:DeleteItem"],
      resources: [table.tableArn],
      conditions: {
        "ForAllValues:StringLike": {
          "dynamodb:LeadingKeys": [...DISCOVERY_SERVICE_WRITE_KEY_PATTERNS],
        },
      },
    });

    const grantTableAccess = (fn: NodejsFunction): void => {
      fn.addToRolePolicy(readTableStatement);
      fn.addToRolePolicy(writeTableStatement);
    };

    /**
     * Every workflow task that assumes the customer's read role runs under
     * this role, named to match `zerverless-connect-<stage>-*` — the same
     * ordinary read-path prefix the customer's `ZerverlessReadRole` trust
     * policy accepts (ADR 014, amended). Discovery never gets the
     * `zerverless-deploy-*` or `zerverless-validate-*` prefixes: it has no
     * business assuming the deployment role, and it isn't the connection
     * validator.
     */
    const assumeRoleCapableRole = new Role(this, "DiscoveryAssumeReadRoleRole", {
      roleName: `${CONNECT_PRINCIPAL_PREFIX}-${config.stage}-disc`,
      assumedBy: new ServicePrincipal("lambda.amazonaws.com"),
    });
    assumeRoleCapableRole.addToPolicy(
      new PolicyStatement({
        effect: Effect.ALLOW,
        actions: ["sts:AssumeRole"],
        // Account is wildcarded because the target is the *customer's*
        // account, unknown at synth time — the role-name half is fixed to
        // exactly the read role name the customer template creates.
        resources: [`arn:${Aws.PARTITION}:iam::*:role/ZerverlessReadRole-*`],
      }),
    );
    assumeRoleCapableRole.addToPolicy(
      new PolicyStatement({
        effect: Effect.ALLOW,
        actions: ["logs:CreateLogGroup", "logs:CreateLogStream", "logs:PutLogEvents"],
        resources: ["*"], // no resource-level support for these three actions
      }),
    );

    // --- Workflow task Lambdas (ADR 018) ---

    const assumeReadRoleFn = createFunction(
      WORKFLOW_DIR,
      "AssumeReadRoleFunction",
      "assume-read-role.ts",
      { role: assumeRoleCapableRole },
    );
    grantTableAccess(assumeReadRoleFn);

    const collectResourcesFn = createFunction(
      WORKFLOW_DIR,
      "CollectResourcesFunction",
      "collect-resources.ts",
      { role: assumeRoleCapableRole, timeoutSeconds: 90 },
    );

    // Normalize also builds relationships in the same invocation (not a
    // separate task) — rawResults (every raw AWS SDK-shaped resource across
    // all ten services) must never enter Step Functions state; carrying it
    // even one hop as this task's own return value was enough to trip the
    // 256KB per-state-transition limit on an account with a few hundred
    // resources.
    const normalizeFn = createFunction(WORKFLOW_DIR, "NormalizeFunction", "normalize.ts", {
      timeoutSeconds: 60,
    });
    grantTableAccess(normalizeFn);

    // Also does what were previously separate StoreWorkloadModel and
    // ProduceFindings tasks, in the same invocation (see compare-state.ts's
    // doc comment) — the enriched resource array (real tags plus AWS's own
    // aws:cloudformation:* tags, ADR 020) is large enough on an account with
    // a few hundred resources that passing it through Step Functions state
    // even one more hop tripped the 256KB per-state-transition limit.
    const compareStateFn = createFunction(WORKFLOW_DIR, "CompareStateFunction", "compare-state.ts", {
      role: assumeRoleCapableRole,
      // Drift detection polls CloudFormation per stack (ADR 019); an account
      // with many stacks needs real headroom even with the concurrency this
      // task now uses internally.
      timeoutSeconds: 300,
    });
    grantTableAccess(compareStateFn);
    eventBus.grantPutEventsTo(compareStateFn);

    const markDiscoveryFailedFn = createFunction(
      WORKFLOW_DIR,
      "MarkDiscoveryFailedFunction",
      "mark-discovery-failed.ts",
    );
    grantTableAccess(markDiscoveryFailedFn);
    eventBus.grantPutEventsTo(markDiscoveryFailedFn);

    // --- DiscoveryWorkflow state machine (ADR 018) ---

    const onFailure = new tasks.LambdaInvoke(this, "MarkDiscoveryFailedTask", {
      lambdaFunction: markDiscoveryFailedFn,
      // Explicit payload rather than the default "pass the whole state" —
      // by the time a late state fails, the accumulated state (every
      // collected resource across ten services) can be large enough to trip
      // Step Functions' 256KB per-state-transition limit on its own. Only
      // these small, always-present fields are ever needed here.
      payload: sfn.TaskInput.fromObject({
        "discoveryId.$": "$.discoveryId",
        "workspaceId.$": "$.workspaceId",
        "projectId.$": "$.projectId",
        "environmentName.$": "$.environmentName",
        "workflowError.$": "$.workflowError",
      }),
      resultPath: sfn.JsonPath.DISCARD,
    }).next(new sfn.Fail(this, "DiscoveryFailed"));

    const catchProps: sfn.CatchProps = { resultPath: "$.workflowError" };

    const assumeReadRoleTask = new tasks.LambdaInvoke(this, "AssumeReadRoleTask", {
      lambdaFunction: assumeReadRoleFn,
      outputPath: "$.Payload",
    }).addCatch(onFailure, catchProps);

    const injectServices = new sfn.Pass(this, "InjectSupportedServices", {
      result: sfn.Result.fromArray([...SUPPORTED_DISCOVERY_SERVICES]),
      resultPath: "$.services",
    });

    const collectResourcesTask = new tasks.LambdaInvoke(this, "CollectResourcesTask", {
      lambdaFunction: collectResourcesFn,
      outputPath: "$.Payload",
    });
    // One Map branch per supported service (ADR 018) — a single service's
    // failure produces an error result for that branch (collectService in
    // packages/aws already catches and returns it) rather than failing the
    // whole discovery, so the Map itself needs no additional Catch.
    const collectResourcesMap = new sfn.Map(this, "CollectResources", {
      itemsPath: "$.services",
      itemSelector: {
        "service.$": "$$.Map.Item.Value",
        "roleArn.$": "$.roleArn",
        "externalId.$": "$.externalId",
        "region.$": "$.region",
        "discoveryId.$": "$.discoveryId",
      },
      resultPath: "$.rawResults",
      maxConcurrency: 5,
    })
      .itemProcessor(collectResourcesTask)
      .addCatch(onFailure, catchProps);

    const normalizeTask = new tasks.LambdaInvoke(this, "NormalizeTask", {
      lambdaFunction: normalizeFn,
      outputPath: "$.Payload",
    }).addCatch(onFailure, catchProps);
    const compareStateTask = new tasks.LambdaInvoke(this, "CompareStateTask", {
      lambdaFunction: compareStateFn,
      outputPath: "$.Payload",
    }).addCatch(onFailure, catchProps);

    const definition = assumeReadRoleTask
      .next(injectServices)
      .next(collectResourcesMap)
      .next(normalizeTask)
      .next(compareStateTask)
      .next(new sfn.Succeed(this, "DiscoveryCompleted"));

    const workflowLogGroup = createFunctionLogGroup(this, "DiscoveryWorkflow", config);
    const workflow = new sfn.StateMachine(this, "DiscoveryWorkflow", {
      stateMachineName: `zerverless-discovery-${config.stage}`,
      definitionBody: sfn.DefinitionBody.fromChainable(definition),
      stateMachineType: sfn.StateMachineType.STANDARD,
      tracingEnabled: true,
      logs: { destination: workflowLogGroup, level: sfn.LogLevel.ERROR },
      timeout: Duration.minutes(15),
    });

    // --- HTTP handlers ---
    // Only StartDiscoveryFunction reads DISCOVERY_WORKFLOW_ARN — it's the
    // only one that calls StartExecution.

    // Critical: the entry point for the whole discovery pipeline — a silent
    // failure here means "Discover" quietly never runs.
    const startDiscovery = createFunction(HANDLERS_DIR, "StartDiscoveryFunction", "start-discovery.ts", {
      critical: true,
    });
    startDiscovery.addEnvironment("DISCOVERY_WORKFLOW_ARN", workflow.stateMachineArn);
    grantTableAccess(startDiscovery);
    workflow.grantStartExecution(startDiscovery);

    const getDiscovery = createFunction(HANDLERS_DIR, "GetDiscoveryFunction", "get-discovery.ts");
    grantTableAccess(getDiscovery);

    const getWorkloadModel = createFunction(
      HANDLERS_DIR,
      "GetWorkloadModelFunction",
      "get-workload-model.ts",
    );
    grantTableAccess(getWorkloadModel);

    const listDriftFindings = createFunction(
      HANDLERS_DIR,
      "ListDriftFindingsFunction",
      "list-drift-findings.ts",
    );
    grantTableAccess(listDriftFindings);

    const authorizedRoutes: [string, HttpMethod, NodejsFunction][] = [
      ["/workspaces/{workspaceId}/discoveries", HttpMethod.POST, startDiscovery],
      ["/workspaces/{workspaceId}/discoveries/{discoveryId}", HttpMethod.GET, getDiscovery],
      [
        "/workspaces/{workspaceId}/projects/{projectId}/environments/{environmentName}/workload-model",
        HttpMethod.GET,
        getWorkloadModel,
      ],
      [
        "/workspaces/{workspaceId}/projects/{projectId}/environments/{environmentName}/drift-findings",
        HttpMethod.GET,
        listDriftFindings,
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
