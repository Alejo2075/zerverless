import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { INSIGHTS_SERVICE_WRITE_KEY_PATTERNS } from "@zerverless/aws";
import { Aws, Duration, Stack, type StackProps } from "aws-cdk-lib";
import type { HttpApi } from "aws-cdk-lib/aws-apigatewayv2";
import { HttpMethod } from "aws-cdk-lib/aws-apigatewayv2";
import type { HttpJwtAuthorizer } from "aws-cdk-lib/aws-apigatewayv2-authorizers";
import { HttpLambdaIntegration } from "aws-cdk-lib/aws-apigatewayv2-integrations";
import type { Table } from "aws-cdk-lib/aws-dynamodb";
import { type EventBus, Rule, Schedule } from "aws-cdk-lib/aws-events";
import * as targets from "aws-cdk-lib/aws-events-targets";
import { Effect, PolicyStatement, Role, ServicePrincipal } from "aws-cdk-lib/aws-iam";
import { Architecture, Runtime, Tracing } from "aws-cdk-lib/aws-lambda";
import { NodejsFunction } from "aws-cdk-lib/aws-lambda-nodejs";
import { BlockPublicAccess, Bucket, BucketEncryption } from "aws-cdk-lib/aws-s3";
import * as sfn from "aws-cdk-lib/aws-stepfunctions";
import * as tasks from "aws-cdk-lib/aws-stepfunctions-tasks";
import type { Construct } from "constructs";

import type { StageConfig } from "../../config/stage.js";
import { CONNECT_PRINCIPAL_PREFIX } from "../../customer-templates/aws-connect-stack.js";
import { addLambdaAlarms, createFunctionLogGroup } from "../constructs/lambda-observability.js";

const REPO_ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..", "..", "..");
const HANDLERS_DIR = join(REPO_ROOT, "services", "insights", "src", "handlers");
const WORKFLOW_DIR = join(REPO_ROOT, "services", "insights", "src", "workflow");

export interface InsightsServiceStackProps extends StackProps {
  config: StageConfig;
  table: Table;
  httpApi: HttpApi;
  authorizer: HttpJwtAuthorizer;
  eventBus: EventBus;
}

/**
 * The `services/insights` backend (ADR 008, Phase 8/9 — Operate + Optimize):
 * one service, one shared `Finding` entity, two halves.
 *
 * Operate: `InvestigationWorkflow` (ad-hoc "explain this" — collect
 * telemetry, analyze with Bedrock, produce findings) plus a scheduled
 * `PollMonitoringConfigsFunction` for the optional continuous monitoring
 * agent (ADR 032).
 *
 * Optimize: `run-optimization-scan.ts` (deterministic `packages/checks`
 * against the already-collected WorkloadModel — no Step Functions needed,
 * no live AWS calls) and `generate-correction.ts` (Bedrock codegen tier,
 * publishes `OptimizationCorrectionGenerated` — the only way a correction
 * ever reaches `services/deployment`, ADR 034).
 *
 * Structurally enforces the plan's Unifying Principle: no Lambda in this
 * stack is ever granted `sts:AssumeRole` on `ZerverlessDeploymentRole-*` or
 * `codebuild:StartBuild` on anything — only the customer's READ role.
 */
export class InsightsServiceStack extends Stack {
  constructor(scope: Construct, id: string, props: InsightsServiceStackProps) {
    super(scope, id, props);
    const { config, table, httpApi, authorizer, eventBus } = props;

    const evidenceBucket = new Bucket(this, "InsightsEvidenceBucket", {
      encryption: BucketEncryption.S3_MANAGED,
      blockPublicAccess: BlockPublicAccess.BLOCK_ALL,
      enforceSSL: true,
      removalPolicy: config.statefulRemovalPolicy,
      autoDeleteObjects: !config.retainData,
      // "Raw telemetry should not be retained longer than necessary"
      // (docs/architecture.md) — much shorter than GenerationArtifactsBucket's
      // 30/90 days, since this is diagnostic evidence, not the product itself.
      lifecycleRules: [{ expiration: Duration.days(7) }],
    });

    const bedrockArns = (modelId: string): { profileArn: string; foundationModelArn: string } => ({
      profileArn: `arn:${Aws.PARTITION}:bedrock:${this.region}:${Aws.ACCOUNT_ID}:inference-profile/${modelId}`,
      foundationModelArn: `arn:${Aws.PARTITION}:bedrock:*::foundation-model/${modelId.replace(/^(us|global)\./, "")}`,
    });
    const analysisModelArns = bedrockArns(config.bedrockAnalysisModelId);
    const codegenModelArns = bedrockArns(config.bedrockCodegenModelId);

    const baseEnvironment: Record<string, string> = {
      TABLE_NAME: table.tableName,
      GSI1_NAME: "GSI1",
      EVENT_BUS_NAME: eventBus.eventBusName,
      EVIDENCE_BUCKET_NAME: evidenceBucket.bucketName,
      BEDROCK_ANALYSIS_MODEL_ID: config.bedrockAnalysisModelId,
      BEDROCK_CODEGEN_MODEL_ID: config.bedrockCodegenModelId,
    };

    const createFunction = (
      dir: string,
      name: string,
      entryFile: string,
      overrides: { role?: Role; timeoutSeconds?: number; memoryMb?: number; critical?: boolean } = {},
    ): NodejsFunction => {
      const fn = new NodejsFunction(this, name, {
        entry: join(dir, entryFile),
        handler: "handler",
        runtime: Runtime.NODEJS_22_X,
        architecture: Architecture.ARM_64,
        memorySize: overrides.memoryMb ?? 256,
        timeout: Duration.seconds(overrides.timeoutSeconds ?? 25),
        tracing: Tracing.ACTIVE,
        logGroup: createFunctionLogGroup(this, name, config),
        environment: baseEnvironment,
        role: overrides.role,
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
    // deliberately excludes CHANGEPLAN/DEPLOYMENT: services/insights never
    // writes those, only ever produces one via the EventBridge handoff
    // (ADR 034) — see INSIGHTS_SERVICE_WRITE_KEY_PATTERNS's own doc comment.
    const writeTableStatement = new PolicyStatement({
      effect: Effect.ALLOW,
      actions: ["dynamodb:PutItem", "dynamodb:UpdateItem", "dynamodb:DeleteItem"],
      resources: [table.tableArn],
      conditions: {
        "ForAllValues:StringLike": {
          "dynamodb:LeadingKeys": [...INSIGHTS_SERVICE_WRITE_KEY_PATTERNS],
        },
      },
    });

    const grantTableAccess = (fn: NodejsFunction): void => {
      fn.addToRolePolicy(readTableStatement);
      fn.addToRolePolicy(writeTableStatement);
    };

    const grantAnalysisModelAccess = (fn: NodejsFunction): void => {
      fn.addToRolePolicy(
        new PolicyStatement({
          effect: Effect.ALLOW,
          actions: ["bedrock:InvokeModel", "bedrock:Converse"],
          resources: [analysisModelArns.profileArn, analysisModelArns.foundationModelArn],
        }),
      );
    };
    const grantCodegenModelAccess = (fn: NodejsFunction): void => {
      fn.addToRolePolicy(
        new PolicyStatement({
          effect: Effect.ALLOW,
          actions: ["bedrock:InvokeModel", "bedrock:Converse"],
          resources: [codegenModelArns.profileArn, codegenModelArns.foundationModelArn],
        }),
      );
    };

    /**
     * The only role in this stack that ever assumes anything in a customer
     * account — and it can only assume `ZerverlessReadRole-*`, never
     * `ZerverlessDeploymentRole-*` (that resource pattern doesn't even
     * appear in this stack). Named to match `zerverless-connect-<stage>-*`,
     * the same read-path prefix `services/discovery`'s workflow role
     * already uses — no new customer-side IAM grant needed.
     */
    const assumeReadRoleCapableRole = new Role(this, "InsightsAssumeReadRoleRole", {
      roleName: `${CONNECT_PRINCIPAL_PREFIX}-${config.stage}-ins`,
      assumedBy: new ServicePrincipal("lambda.amazonaws.com"),
    });
    assumeReadRoleCapableRole.addToPolicy(
      new PolicyStatement({
        effect: Effect.ALLOW,
        actions: ["sts:AssumeRole"],
        resources: [`arn:${Aws.PARTITION}:iam::*:role/ZerverlessReadRole-*`],
      }),
    );
    assumeReadRoleCapableRole.addToPolicy(
      new PolicyStatement({
        effect: Effect.ALLOW,
        actions: ["logs:CreateLogGroup", "logs:CreateLogStream", "logs:PutLogEvents"],
        resources: ["*"], // no resource-level support for these three actions
      }),
    );
    evidenceBucket.grantReadWrite(assumeReadRoleCapableRole);
    assumeReadRoleCapableRole.addToPolicy(readTableStatement);
    assumeReadRoleCapableRole.addToPolicy(writeTableStatement);

    // --- InvestigationWorkflow (Operate — docs/product.md's on-demand "explain this") ---

    const collectTelemetryFn = createFunction(WORKFLOW_DIR, "CollectTelemetryFunction", "collect-telemetry.ts", {
      role: assumeReadRoleCapableRole,
      timeoutSeconds: 90,
    });

    // Critical: the paid Bedrock analysis call in the investigation
    // workflow — a silent failure here burns the investigation with no
    // findings and no visible signal.
    const analyzeWithBedrockFn = createFunction(
      WORKFLOW_DIR,
      "AnalyzeWithBedrockFunction",
      "analyze-with-bedrock.ts",
      { timeoutSeconds: 60, critical: true },
    );
    grantAnalysisModelAccess(analyzeWithBedrockFn);

    const produceFindingsFn = createFunction(WORKFLOW_DIR, "ProduceFindingsFunction", "produce-findings.ts");
    grantTableAccess(produceFindingsFn);

    const markInvestigationFailedFn = createFunction(
      WORKFLOW_DIR,
      "MarkInvestigationFailedFunction",
      "mark-investigation-failed.ts",
    );
    grantTableAccess(markInvestigationFailedFn);

    const onFailure = new tasks.LambdaInvoke(this, "MarkInvestigationFailedTask", {
      lambdaFunction: markInvestigationFailedFn,
      payload: sfn.TaskInput.fromObject({
        "investigationId.$": "$.investigationId",
        "workspaceId.$": "$.workspaceId",
        "workflowError.$": "$.workflowError",
      }),
      resultPath: sfn.JsonPath.DISCARD,
    }).next(new sfn.Fail(this, "InvestigationFailed"));

    const catchProps: sfn.CatchProps = { resultPath: "$.workflowError" };

    const collectTelemetryTask = new tasks.LambdaInvoke(this, "CollectTelemetryTask", {
      lambdaFunction: collectTelemetryFn,
      outputPath: "$.Payload",
    }).addCatch(onFailure, catchProps);

    const analyzeWithBedrockTask = new tasks.LambdaInvoke(this, "AnalyzeWithBedrockTask", {
      lambdaFunction: analyzeWithBedrockFn,
      outputPath: "$.Payload",
    }).addCatch(onFailure, catchProps);

    const produceFindingsTask = new tasks.LambdaInvoke(this, "ProduceFindingsTask", {
      lambdaFunction: produceFindingsFn,
      outputPath: "$.Payload",
    }).addCatch(onFailure, catchProps);

    const investigationDefinition = collectTelemetryTask
      .next(analyzeWithBedrockTask)
      .next(produceFindingsTask)
      .next(new sfn.Succeed(this, "InvestigationCompleted"));

    const investigationWorkflowLogGroup = createFunctionLogGroup(this, "InvestigationWorkflow", config);
    const investigationWorkflow = new sfn.StateMachine(this, "InvestigationWorkflow", {
      stateMachineName: `zerverless-insights-investigation-${config.stage}`,
      definitionBody: sfn.DefinitionBody.fromChainable(investigationDefinition),
      stateMachineType: sfn.StateMachineType.STANDARD,
      tracingEnabled: true,
      logs: { destination: investigationWorkflowLogGroup, level: sfn.LogLevel.ERROR },
      timeout: Duration.minutes(10),
    });

    // --- Operate HTTP handlers ---

    const startInvestigation = createFunction(HANDLERS_DIR, "StartInvestigationFunction", "start-investigation.ts");
    startInvestigation.addEnvironment("INVESTIGATION_WORKFLOW_ARN", investigationWorkflow.stateMachineArn);
    grantTableAccess(startInvestigation);
    investigationWorkflow.grantStartExecution(startInvestigation);

    const getInvestigation = createFunction(HANDLERS_DIR, "GetInvestigationFunction", "get-investigation.ts");
    grantTableAccess(getInvestigation);

    const getMonitoringConfig = createFunction(HANDLERS_DIR, "GetMonitoringConfigFunction", "get-monitoring-config.ts");
    grantTableAccess(getMonitoringConfig);

    const putMonitoringConfig = createFunction(HANDLERS_DIR, "PutMonitoringConfigFunction", "put-monitoring-config.ts");
    grantTableAccess(putMonitoringConfig);

    // --- Shared Findings handlers (Operate + Optimize) ---

    const listFindings = createFunction(HANDLERS_DIR, "ListFindingsFunction", "list-findings.ts");
    grantTableAccess(listFindings);

    const getFinding = createFunction(HANDLERS_DIR, "GetFindingFunction", "get-finding.ts");
    grantTableAccess(getFinding);

    const updateFindingStatus = createFunction(HANDLERS_DIR, "UpdateFindingStatusFunction", "update-finding-status.ts");
    grantTableAccess(updateFindingStatus);

    // --- Optimize HTTP handlers ---

    const listChecks = createFunction(HANDLERS_DIR, "ListChecksFunction", "list-checks.ts");
    grantTableAccess(listChecks);

    const runOptimizationScan = createFunction(HANDLERS_DIR, "RunOptimizationScanFunction", "run-optimization-scan.ts", {
      timeoutSeconds: 60,
    });
    grantTableAccess(runOptimizationScan);

    const generateCorrection = createFunction(HANDLERS_DIR, "GenerateCorrectionFunction", "generate-correction.ts", {
      timeoutSeconds: 60,
    });
    grantTableAccess(generateCorrection);
    grantCodegenModelAccess(generateCorrection);
    evidenceBucket.grantReadWrite(generateCorrection);
    eventBus.grantPutEventsTo(generateCorrection);

    // --- Continuous monitoring (ADR 032) ---
    // Zero write/deploy IAM on this function, by construction — "cannot
    // automatically modify workloads" (product.md) enforced structurally.

    const pollMonitoringConfigs = createFunction(
      HANDLERS_DIR,
      "PollMonitoringConfigsFunction",
      "poll-monitoring-configs.ts",
      { timeoutSeconds: 120 },
    );
    grantTableAccess(pollMonitoringConfigs);

    new Rule(this, "PollMonitoringConfigsSchedule", {
      schedule: Schedule.rate(Duration.minutes(15)),
      targets: [new targets.LambdaFunction(pollMonitoringConfigs)],
    });

    // --- HTTP routes ---

    const authorizedRoutes: [string, HttpMethod, NodejsFunction][] = [
      ["/workspaces/{workspaceId}/investigations", HttpMethod.POST, startInvestigation],
      ["/workspaces/{workspaceId}/investigations/{investigationId}", HttpMethod.GET, getInvestigation],
      ["/workspaces/{workspaceId}/findings", HttpMethod.GET, listFindings],
      ["/workspaces/{workspaceId}/findings/{findingId}", HttpMethod.GET, getFinding],
      ["/workspaces/{workspaceId}/findings/{findingId}/status", HttpMethod.POST, updateFindingStatus],
      ["/workspaces/{workspaceId}/findings/{findingId}/generate-correction", HttpMethod.POST, generateCorrection],
      ["/workspaces/{workspaceId}/checks", HttpMethod.GET, listChecks],
      ["/workspaces/{workspaceId}/optimization-scans", HttpMethod.POST, runOptimizationScan],
      ["/workspaces/{workspaceId}/monitoring-config", HttpMethod.GET, getMonitoringConfig],
      ["/workspaces/{workspaceId}/monitoring-config", HttpMethod.PUT, putMonitoringConfig],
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
