import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { DEPLOYMENT_SERVICE_WRITE_KEY_PATTERNS } from "@zerverless/aws";
import { Aws, Duration, Stack, type StackProps } from "aws-cdk-lib";
import type { HttpApi } from "aws-cdk-lib/aws-apigatewayv2";
import { HttpMethod } from "aws-cdk-lib/aws-apigatewayv2";
import type { HttpJwtAuthorizer } from "aws-cdk-lib/aws-apigatewayv2-authorizers";
import { HttpLambdaIntegration } from "aws-cdk-lib/aws-apigatewayv2-integrations";
import { BuildSpec, Cache, LinuxBuildImage, Project, Source } from "aws-cdk-lib/aws-codebuild";
import type { Table } from "aws-cdk-lib/aws-dynamodb";
import type { EventBus } from "aws-cdk-lib/aws-events";
import * as targets from "aws-cdk-lib/aws-events-targets";
import { Rule } from "aws-cdk-lib/aws-events";
import { Effect, PolicyStatement, Role, ServicePrincipal } from "aws-cdk-lib/aws-iam";
import { Architecture, Runtime, Tracing } from "aws-cdk-lib/aws-lambda";
import { NodejsFunction } from "aws-cdk-lib/aws-lambda-nodejs";
import type { IBucket } from "aws-cdk-lib/aws-s3";
import { Asset } from "aws-cdk-lib/aws-s3-assets";
import * as sfn from "aws-cdk-lib/aws-stepfunctions";
import * as tasks from "aws-cdk-lib/aws-stepfunctions-tasks";
import type { Construct } from "constructs";

import type { StageConfig } from "../../config/stage.js";
import { DEPLOY_PRINCIPAL_PREFIX } from "../../customer-templates/aws-connect-stack.js";
import { addLambdaAlarms, createFunctionLogGroup } from "../constructs/lambda-observability.js";

const REPO_ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..", "..", "..");
const HANDLERS_DIR = join(REPO_ROOT, "services", "deployment", "src", "handlers");
const WORKFLOW_DIR = join(REPO_ROOT, "services", "deployment", "src", "workflow");
const RUNNER_DIR = join(REPO_ROOT, "services", "deployment", "runner");

export interface DeploymentServiceStackProps extends StackProps {
  config: StageConfig;
  table: Table;
  httpApi: HttpApi;
  authorizer: HttpJwtAuthorizer;
  eventBus: EventBus;
  /** The GeneratedProject/Finding content bucket — shared with services/generation (ADR 024). */
  artifactsBucket: IBucket;
}

/**
 * The `services/deployment` backend (ADR 008, Phase 7 — Deploy): the full
 * Change Plan lifecycle (Draft → Validating → Ready for Review → Approved →
 * Deploying → Verifying → Completed, ADR 005) that generalizes ADR 022's
 * narrow generation-only deploy trigger. This is now the ONLY path into a
 * customer's AWS account — Create, Operate, and Optimize all produce
 * Change Plans here, never deploy directly (see the plan's Unifying
 * Principle). Mirrors GenerationServiceStack's shape for the validate/deploy
 * CodeBuild split.
 */
export class DeploymentServiceStack extends Stack {
  constructor(scope: Construct, id: string, props: DeploymentServiceStackProps) {
    super(scope, id, props);
    const { config, table, httpApi, authorizer, eventBus, artifactsBucket } = props;

    const validateProjectName = `zerverless-deployment-validate-${config.stage}`;
    const deployProjectName = `zerverless-deployment-deploy-${config.stage}`;

    const baseEnvironment: Record<string, string> = {
      TABLE_NAME: table.tableName,
      GSI1_NAME: "GSI1",
      EVENT_BUS_NAME: eventBus.eventBusName,
      DEPLOYMENT_VALIDATE_PROJECT_NAME: validateProjectName,
      DEPLOYMENT_DEPLOY_PROJECT_NAME: deployProjectName,
    };

    const createFunction = (
      dir: string,
      name: string,
      entryFile: string,
      overrides: { timeoutSeconds?: number; memoryMb?: number; critical?: boolean } = {},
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
    // restricted to this service's own two entity types.
    const writeTableStatement = new PolicyStatement({
      effect: Effect.ALLOW,
      actions: ["dynamodb:PutItem", "dynamodb:UpdateItem", "dynamodb:DeleteItem"],
      resources: [table.tableArn],
      conditions: {
        "ForAllValues:StringLike": {
          "dynamodb:LeadingKeys": [...DEPLOYMENT_SERVICE_WRITE_KEY_PATTERNS],
        },
      },
    });

    const grantTableAccess = (fn: NodejsFunction): void => {
      fn.addToRolePolicy(readTableStatement);
      fn.addToRolePolicy(writeTableStatement);
    };

    // --- CodeBuild runner asset (shared by validate + deploy projects) ---

    const runnerAsset = new Asset(this, "DeploymentRunnerAsset", { path: RUNNER_DIR });

    const validateRole = new Role(this, "DeploymentValidateRole", {
      assumedBy: new ServicePrincipal("codebuild.amazonaws.com"),
    });
    validateRole.addToPolicy(
      new PolicyStatement({
        effect: Effect.ALLOW,
        actions: ["logs:CreateLogGroup", "logs:CreateLogStream", "logs:PutLogEvents"],
        resources: ["*"], // no resource-level support for these three actions
      }),
    );
    // Runs AI-generated code: read-only on artifacts, write only its report.
    artifactsBucket.grantRead(validateRole);
    artifactsBucket.grantPut(validateRole, "validation-results/*");
    runnerAsset.grantRead(validateRole);

    const validateLogGroup = createFunctionLogGroup(this, "DeploymentValidate", config);
    const validateProject = new Project(this, "DeploymentValidateProject", {
      projectName: validateProjectName,
      role: validateRole,
      source: Source.s3({ bucket: runnerAsset.bucket, path: runnerAsset.s3ObjectKey }),
      buildSpec: BuildSpec.fromSourceFilename("buildspec-validate.yml"),
      environment: { buildImage: LinuxBuildImage.STANDARD_7_0 },
      cache: Cache.none(), // multi-tenant execution environment (ADR 006)
      timeout: Duration.minutes(15),
      logging: { cloudWatch: { logGroup: validateLogGroup } },
    });

    // Named to match `${DEPLOY_PRINCIPAL_PREFIX}-<stage>-*` — the customer
    // template's deployment-role trust policy (ADR 014) only accepts
    // `sts:AssumeRole` from a principal ARN matching this exact pattern.
    const deployRole = new Role(this, "DeploymentDeployRole", {
      roleName: `${DEPLOY_PRINCIPAL_PREFIX}-${config.stage}-deployment`,
      assumedBy: new ServicePrincipal("codebuild.amazonaws.com"),
    });
    deployRole.addToPolicy(
      new PolicyStatement({
        effect: Effect.ALLOW,
        actions: ["sts:AssumeRole"],
        resources: [`arn:${Aws.PARTITION}:iam::*:role/ZerverlessDeploymentRole-*`],
      }),
    );
    deployRole.addToPolicy(
      new PolicyStatement({
        effect: Effect.ALLOW,
        actions: ["dynamodb:UpdateItem"],
        resources: [table.tableArn],
        conditions: {
          "ForAllValues:StringLike": { "dynamodb:LeadingKeys": ["WORKSPACE#*#DEPLOYMENT"] },
        },
      }),
    );
    deployRole.addToPolicy(
      new PolicyStatement({
        effect: Effect.ALLOW,
        actions: ["logs:CreateLogGroup", "logs:CreateLogStream", "logs:PutLogEvents"],
        resources: ["*"],
      }),
    );
    artifactsBucket.grantRead(deployRole);
    runnerAsset.grantRead(deployRole);

    const deployLogGroup = createFunctionLogGroup(this, "DeploymentDeploy", config);
    new Project(this, "DeploymentDeployProject", {
      projectName: deployProjectName,
      role: deployRole,
      source: Source.s3({ bucket: runnerAsset.bucket, path: runnerAsset.s3ObjectKey }),
      environment: { buildImage: LinuxBuildImage.STANDARD_7_0 },
      cache: Cache.none(), // multi-tenant execution environment (ADR 006)
      timeout: Duration.minutes(30),
      logging: { cloudWatch: { logGroup: deployLogGroup } },
    });

    // --- ChangePlanValidationWorkflow (ADR 027) ---

    const markChangePlanFailedFn = createFunction(WORKFLOW_DIR, "MarkChangePlanFailedFunction", "mark-change-plan-failed.ts");
    grantTableAccess(markChangePlanFailedFn);

    const storeValidationResultFn = createFunction(
      WORKFLOW_DIR,
      "StoreChangePlanValidationResultFunction",
      "store-change-plan-validation-result.ts",
    );
    artifactsBucket.grantRead(storeValidationResultFn);

    const markReadyForReviewFn = createFunction(
      WORKFLOW_DIR,
      "MarkChangePlanReadyForReviewFunction",
      "mark-change-plan-ready-for-review.ts",
    );
    grantTableAccess(markReadyForReviewFn);

    const onFailure = new tasks.LambdaInvoke(this, "MarkChangePlanFailedTask", {
      lambdaFunction: markChangePlanFailedFn,
      payload: sfn.TaskInput.fromObject({
        "changePlanId.$": "$.changePlanId",
        "workspaceId.$": "$.workspaceId",
        "workflowError.$": "$.workflowError",
      }),
      resultPath: sfn.JsonPath.DISCARD,
    }).next(new sfn.Fail(this, "ChangePlanValidationFailed"));

    const catchProps: sfn.CatchProps = { resultPath: "$.workflowError" };

    // A random, per-execution key for the validation report (security fix):
    // the validate build runs AI-generated code, so its role can only write
    // under validation-results/ — never to any workspace's artifacts — and
    // can't forge another execution's report without knowing its key.
    const assignValidationResultKey = new sfn.Pass(this, "AssignValidationResultKey", {
      parameters: { key: sfn.JsonPath.format("validation-results/{}.json", sfn.JsonPath.uuid()) },
      resultPath: "$.validationResult",
    });

    const validateBuildTask = new tasks.CodeBuildStartBuild(this, "ValidateChangePlanBuildTask", {
      project: validateProject,
      integrationPattern: sfn.IntegrationPattern.RUN_JOB,
      environmentVariablesOverride: {
        ARTIFACTS_BUCKET: { value: sfn.JsonPath.stringAt("$.s3Bucket") },
        CHANGE_PLAN_S3_PREFIX: { value: sfn.JsonPath.stringAt("$.s3Prefix") },
        VALIDATION_RESULT_KEY: { value: sfn.JsonPath.stringAt("$.validationResult.key") },
      },
      resultPath: sfn.JsonPath.DISCARD,
    }).addCatch(onFailure, catchProps);

    const storeValidationResultTask = new tasks.LambdaInvoke(this, "StoreChangePlanValidationResultTask", {
      lambdaFunction: storeValidationResultFn,
      outputPath: "$.Payload",
    }).addCatch(onFailure, catchProps);

    const markReadyForReviewTask = new tasks.LambdaInvoke(this, "MarkChangePlanReadyForReviewTask", {
      lambdaFunction: markReadyForReviewFn,
      outputPath: "$.Payload",
    }).addCatch(onFailure, catchProps);

    const definition = assignValidationResultKey
      .next(validateBuildTask)
      .next(storeValidationResultTask)
      .next(markReadyForReviewTask)
      .next(new sfn.Succeed(this, "ChangePlanReadyForReview"));

    const workflowLogGroup = createFunctionLogGroup(this, "ChangePlanValidationWorkflow", config);
    const validationWorkflow = new sfn.StateMachine(this, "ChangePlanValidationWorkflow", {
      stateMachineName: `zerverless-deployment-validate-workflow-${config.stage}`,
      definitionBody: sfn.DefinitionBody.fromChainable(definition),
      stateMachineType: sfn.StateMachineType.STANDARD,
      tracingEnabled: true,
      logs: { destination: workflowLogGroup, level: sfn.LogLevel.ERROR },
      timeout: Duration.minutes(15),
    });

    // --- HTTP handlers ---

    // Critical: kicks off the deployment validation workflow — a silent
    // failure here means a submitted Change Plan quietly never gets validated.
    const startChangePlanFromGeneratedProject = createFunction(
      HANDLERS_DIR,
      "StartChangePlanFromGeneratedProjectFunction",
      "start-change-plan-from-generated-project.ts",
      { critical: true },
    );
    startChangePlanFromGeneratedProject.addEnvironment(
      "CHANGE_PLAN_VALIDATION_WORKFLOW_ARN",
      validationWorkflow.stateMachineArn,
    );
    grantTableAccess(startChangePlanFromGeneratedProject);
    validationWorkflow.grantStartExecution(startChangePlanFromGeneratedProject);

    const getChangePlan = createFunction(HANDLERS_DIR, "GetChangePlanFunction", "get-change-plan.ts");
    grantTableAccess(getChangePlan);

    const listChangePlans = createFunction(HANDLERS_DIR, "ListChangePlansFunction", "list-change-plans.ts");
    grantTableAccess(listChangePlans);

    const rejectChangePlan = createFunction(HANDLERS_DIR, "RejectChangePlanFunction", "reject-change-plan.ts");
    grantTableAccess(rejectChangePlan);

    // Critical: the ADR-005 human approval gate — a silent failure here
    // means an approved Change Plan quietly never deploys.
    const approveChangePlan = createFunction(
      HANDLERS_DIR,
      "ApproveChangePlanFunction",
      "approve-change-plan.ts",
      { timeoutSeconds: 30, critical: true },
    );
    grantTableAccess(approveChangePlan);
    approveChangePlan.addToRolePolicy(
      new PolicyStatement({
        effect: Effect.ALLOW,
        actions: ["codebuild:StartBuild"],
        resources: [`arn:${Aws.PARTITION}:codebuild:${this.region}:${Aws.ACCOUNT_ID}:project/${deployProjectName}`],
      }),
    );

    const getDeployment = createFunction(HANDLERS_DIR, "GetDeploymentFunction", "get-deployment.ts");
    grantTableAccess(getDeployment);

    const listDeployments = createFunction(HANDLERS_DIR, "ListDeploymentsFunction", "list-deployments.ts");
    grantTableAccess(listDeployments);

    // Manual redeploy of a completed Change Plan — a permission-checked,
    // explicit action like approval (ADR 005/028), so it is critical too.
    const redeployChangePlan = createFunction(
      HANDLERS_DIR,
      "RedeployChangePlanFunction",
      "redeploy-change-plan.ts",
      { timeoutSeconds: 30, critical: true },
    );
    grantTableAccess(redeployChangePlan);

    const startDeployBuildStatement = new PolicyStatement({
      effect: Effect.ALLOW,
      actions: ["codebuild:StartBuild"],
      resources: [`arn:${Aws.PARTITION}:codebuild:${this.region}:${Aws.ACCOUNT_ID}:project/${deployProjectName}`],
    });
    redeployChangePlan.addToRolePolicy(startDeployBuildStatement);

    // --- Deployment completion: closes Deployment + Change Plan when the
    // deploy run ends (CodeBuild state changes go to the default bus). ---

    // Critical: if this fails silently, Change Plans stay "deploying" forever.
    const completeDeployment = createFunction(HANDLERS_DIR, "CompleteDeploymentFunction", "complete-deployment.ts", {
      critical: true,
    });
    grantTableAccess(completeDeployment);

    new Rule(this, "DeployBuildFinishedRule", {
      description: "Hands the final status of every deploy run to services/deployment.",
      eventPattern: {
        source: ["aws.codebuild"],
        detailType: ["CodeBuild Build State Change"],
        detail: {
          "project-name": [deployProjectName],
          "build-status": ["SUCCEEDED", "FAILED", "FAULT", "STOPPED", "TIMED_OUT"],
        },
      },
      targets: [new targets.LambdaFunction(completeDeployment, { retryAttempts: 4 })],
    });

    // --- Optimize handoff subscriber (ADR 034) ---

    const handleOptimizationCorrection = createFunction(
      HANDLERS_DIR,
      "HandleOptimizationCorrectionFunction",
      "handle-optimization-correction.ts",
    );
    handleOptimizationCorrection.addEnvironment(
      "CHANGE_PLAN_VALIDATION_WORKFLOW_ARN",
      validationWorkflow.stateMachineArn,
    );
    grantTableAccess(handleOptimizationCorrection);
    validationWorkflow.grantStartExecution(handleOptimizationCorrection);
    eventBus.grantPutEventsTo(handleOptimizationCorrection);

    new Rule(this, "OptimizationCorrectionGeneratedRule", {
      eventBus,
      eventPattern: { source: ["zerverless.insights"], detailType: ["OptimizationCorrectionGenerated"] },
      targets: [new targets.LambdaFunction(handleOptimizationCorrection)],
    });

    // --- HTTP routes ---

    const authorizedRoutes: [string, HttpMethod, NodejsFunction][] = [
      [
        "/workspaces/{workspaceId}/generated-projects/{generatedProjectId}/change-plan",
        HttpMethod.POST,
        startChangePlanFromGeneratedProject,
      ],
      ["/workspaces/{workspaceId}/change-plans", HttpMethod.GET, listChangePlans],
      ["/workspaces/{workspaceId}/change-plans/{changePlanId}", HttpMethod.GET, getChangePlan],
      ["/workspaces/{workspaceId}/change-plans/{changePlanId}/approve", HttpMethod.POST, approveChangePlan],
      ["/workspaces/{workspaceId}/change-plans/{changePlanId}/reject", HttpMethod.POST, rejectChangePlan],
      ["/workspaces/{workspaceId}/change-plans/{changePlanId}/redeploy", HttpMethod.POST, redeployChangePlan],
      ["/workspaces/{workspaceId}/deployments", HttpMethod.GET, listDeployments],
      ["/workspaces/{workspaceId}/deployments/{deploymentId}", HttpMethod.GET, getDeployment],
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
