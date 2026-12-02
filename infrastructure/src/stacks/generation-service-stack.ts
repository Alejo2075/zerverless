import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { GENERATION_SERVICE_WRITE_KEY_PATTERNS } from "@zerverless/aws";
import { Aws, Duration, Stack, type StackProps } from "aws-cdk-lib";
import type { HttpApi } from "aws-cdk-lib/aws-apigatewayv2";
import { HttpMethod } from "aws-cdk-lib/aws-apigatewayv2";
import type { HttpJwtAuthorizer } from "aws-cdk-lib/aws-apigatewayv2-authorizers";
import { HttpLambdaIntegration } from "aws-cdk-lib/aws-apigatewayv2-integrations";
import { BuildSpec, Cache, LinuxBuildImage, Project, Source } from "aws-cdk-lib/aws-codebuild";
import type { Table } from "aws-cdk-lib/aws-dynamodb";
import type { EventBus } from "aws-cdk-lib/aws-events";
import { Effect, PolicyStatement, Role, ServicePrincipal } from "aws-cdk-lib/aws-iam";
import { Architecture, Runtime, Tracing } from "aws-cdk-lib/aws-lambda";
import { NodejsFunction } from "aws-cdk-lib/aws-lambda-nodejs";
import { BlockPublicAccess, Bucket, BucketEncryption } from "aws-cdk-lib/aws-s3";
import { Asset } from "aws-cdk-lib/aws-s3-assets";
import * as sfn from "aws-cdk-lib/aws-stepfunctions";
import * as tasks from "aws-cdk-lib/aws-stepfunctions-tasks";
import type { Construct } from "constructs";

import type { StageConfig } from "../../config/stage.js";
import { addLambdaAlarms, createFunctionLogGroup } from "../constructs/lambda-observability.js";

const REPO_ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..", "..", "..");
const HANDLERS_DIR = join(REPO_ROOT, "services", "generation", "src", "handlers");
const WORKFLOW_DIR = join(REPO_ROOT, "services", "generation", "src", "workflow");
const RUNNER_DIR = join(REPO_ROOT, "services", "generation", "runner");

export interface GenerationServiceStackProps extends StackProps {
  config: StageConfig;
  table: Table;
  httpApi: HttpApi;
  authorizer: HttpJwtAuthorizer;
  eventBus: EventBus;
}

/**
 * The `services/generation` backend (ADR 008, Phase 6 — Create): chat with
 * Bedrock to reach an agreed `ApplicationSpec` (ADR 021), a `GenerationWorkflow`
 * state machine that renders and validates the real project (ADR 023/024),
 * and a narrow CodeBuild-triggered deploy of that one project (ADR 022 — not
 * the full Change Plan lifecycle Phase 7 will own). Follows
 * `DiscoveryServiceStack`'s shape for the HTTP/Lambda/Step-Functions halves.
 */
export class GenerationServiceStack extends Stack {
  /**
   * Exposed for DeploymentServiceStack/InsightsServiceStack — Create's
   * GeneratedProject content and Optimize's generated-correction content
   * both live here too (ADR 024's manifest-in-DynamoDB/content-in-S3
   * pattern extends naturally to every producer of a Change Plan, rather
   * than provisioning a separate bucket per service for the same purpose).
   */
  public readonly artifactsBucket: Bucket;

  constructor(scope: Construct, id: string, props: GenerationServiceStackProps) {
    super(scope, id, props);
    const { config, table, httpApi, authorizer, eventBus } = props;

    const artifactsBucket = new Bucket(this, "GenerationArtifactsBucket", {
      encryption: BucketEncryption.S3_MANAGED,
      blockPublicAccess: BlockPublicAccess.BLOCK_ALL,
      enforceSSL: true,
      removalPolicy: config.statefulRemovalPolicy,
      autoDeleteObjects: !config.retainData,
      lifecycleRules: [{ expiration: Duration.days(config.retainData ? 90 : 30) }],
    });
    this.artifactsBucket = artifactsBucket;

    // Current Claude models only support on-demand invocation through a
    // cross-region inference profile (config.bedrockPlanningModelId /
    // bedrockCodegenModelId are profile ids, e.g.
    // "us.anthropic.claude-sonnet-5"), not a bare foundation-model id —
    // unlike the retired model this originally targeted. The profile ARN is
    // account-scoped; the underlying foundation-model permission (wildcard
    // region, no account id — shared across every AWS customer) is required
    // too, since the profile routes the actual invocation to one of several
    // regions (ADR 021, ADR 025).
    const bedrockArns = (modelId: string): { profileArn: string; foundationModelArn: string } => ({
      profileArn: `arn:${Aws.PARTITION}:bedrock:${this.region}:${Aws.ACCOUNT_ID}:inference-profile/${modelId}`,
      foundationModelArn: `arn:${Aws.PARTITION}:bedrock:*::foundation-model/${modelId.replace(/^(us|global)\./, "")}`,
    });
    const planningModelArns = bedrockArns(config.bedrockPlanningModelId);
    const codegenModelArns = bedrockArns(config.bedrockCodegenModelId);

    // GENERATION_WORKFLOW_ARN deliberately isn't here, same
    // circular-CloudFormation-dependency reason as discovery-service-stack.ts:
    // the state machine depends on its own task Lambdas. Only
    // StartGenerationFunction gets it, via addEnvironment below.
    const baseEnvironment: Record<string, string> = {
      TABLE_NAME: table.tableName,
      GSI1_NAME: "GSI1",
      EVENT_BUS_NAME: eventBus.eventBusName,
      ARTIFACTS_BUCKET_NAME: artifactsBucket.bucketName,
      BEDROCK_PLANNING_MODEL_ID: config.bedrockPlanningModelId,
      BEDROCK_CODEGEN_MODEL_ID: config.bedrockCodegenModelId,
      CODEBUILD_PROJECT_NAME: `zerverless-generation-deploy-${config.stage}`,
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
        // Same bundling settings as discovery-service-stack.ts and the same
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
    // restricted to this service's own three entity types.
    const writeTableStatement = new PolicyStatement({
      effect: Effect.ALLOW,
      actions: ["dynamodb:PutItem", "dynamodb:UpdateItem", "dynamodb:DeleteItem"],
      resources: [table.tableArn],
      conditions: {
        "ForAllValues:StringLike": {
          "dynamodb:LeadingKeys": [...GENERATION_SERVICE_WRITE_KEY_PATTERNS],
        },
      },
    });

    const grantTableAccess = (fn: NodejsFunction): void => {
      fn.addToRolePolicy(readTableStatement);
      fn.addToRolePolicy(writeTableStatement);
    };

    const grantPlanningModelAccess = (fn: NodejsFunction): void => {
      fn.addToRolePolicy(
        new PolicyStatement({
          effect: Effect.ALLOW,
          actions: ["bedrock:InvokeModel", "bedrock:Converse"],
          resources: [planningModelArns.profileArn, planningModelArns.foundationModelArn],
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

    const grantArtifactsAccess = (fn: NodejsFunction): void => {
      artifactsBucket.grantReadWrite(fn);
    };

    // --- Chat handlers (ADR 021) ---

    const startGenerationSession = createFunction(
      HANDLERS_DIR,
      "StartGenerationSessionFunction",
      "start-generation-session.ts",
    );
    grantTableAccess(startGenerationSession);

    const sendGenerationMessage = createFunction(
      HANDLERS_DIR,
      "SendGenerationMessageFunction",
      "send-generation-message.ts",
      { timeoutSeconds: 60 },
    );
    grantTableAccess(sendGenerationMessage);
    grantPlanningModelAccess(sendGenerationMessage);

    const getGenerationSession = createFunction(
      HANDLERS_DIR,
      "GetGenerationSessionFunction",
      "get-generation-session.ts",
    );
    grantTableAccess(getGenerationSession);

    // --- Generation workflow task Lambdas (ADR 025) ---

    const planProjectFilesFn = createFunction(
      WORKFLOW_DIR,
      "PlanProjectFilesFunction",
      "plan-project-files.ts",
      { timeoutSeconds: 60 },
    );
    grantPlanningModelAccess(planProjectFilesFn);

    const generateFileContentFn = createFunction(
      WORKFLOW_DIR,
      "GenerateFileContentFunction",
      "generate-file-content.ts",
      { timeoutSeconds: 60 },
    );
    grantCodegenModelAccess(generateFileContentFn);
    grantArtifactsAccess(generateFileContentFn);

    const validateGeneratedProjectFn = createFunction(
      WORKFLOW_DIR,
      "ValidateGeneratedProjectFunction",
      "validate-generated-project.ts",
    );
    grantArtifactsAccess(validateGeneratedProjectFn);

    const storeGeneratedProjectFn = createFunction(
      WORKFLOW_DIR,
      "StoreGeneratedProjectFunction",
      "store-generated-project.ts",
    );
    grantTableAccess(storeGeneratedProjectFn);
    eventBus.grantPutEventsTo(storeGeneratedProjectFn);

    const markGenerationFailedFn = createFunction(
      WORKFLOW_DIR,
      "MarkGenerationFailedFunction",
      "mark-generation-failed.ts",
    );
    grantTableAccess(markGenerationFailedFn);
    eventBus.grantPutEventsTo(markGenerationFailedFn);

    // --- Generation-time validation (ADR 026 — supersedes ADR 023) ---
    // Real `npm install` + `tsc --noEmit` + `cdk synth`, as a native Step
    // Functions .sync CodeBuild task — no Lambda-hosted polling loop needed,
    // Step Functions itself waits for the build to finish. Deliberately its
    // own role, separate from GenerationDeployRole below: validation never
    // assumes a customer's deploy role and never runs `cdk deploy`.

    // The buildspec + its shell reporting scripts are static files in this
    // repo, bundled as a CDK asset so CodeBuild has them at the source root
    // (the generated *project* itself is synced separately, at build time,
    // from GenerationArtifactsBucket). Shared by both the validate and
    // deploy CodeBuild projects (below).
    const runnerAsset = new Asset(this, "GenerationRunnerAsset", { path: RUNNER_DIR });

    const validateRole = new Role(this, "GenerationValidateRole", {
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

    const validateLogGroup = createFunctionLogGroup(this, "GenerationValidate", config);
    const validateProject = new Project(this, "GenerationValidateProject", {
      projectName: `zerverless-generation-validate-${config.stage}`,
      role: validateRole,
      source: Source.s3({ bucket: runnerAsset.bucket, path: runnerAsset.s3ObjectKey }),
      buildSpec: BuildSpec.fromSourceFilename("buildspec-validate.yml"),
      environment: { buildImage: LinuxBuildImage.STANDARD_7_0 },
      // Multi-tenant execution environment (ADR 006) — same reasoning as
      // GenerationDeployProject below.
      cache: Cache.none(),
      timeout: Duration.minutes(15),
      logging: { cloudWatch: { logGroup: validateLogGroup } },
    });

    // --- GenerationWorkflow state machine (ADR 025/026) ---

    const onFailure = new tasks.LambdaInvoke(this, "MarkGenerationFailedTask", {
      lambdaFunction: markGenerationFailedFn,
      payload: sfn.TaskInput.fromObject({
        "generatedProjectId.$": "$.generatedProjectId",
        "generationSessionId.$": "$.generationSessionId",
        "workspaceId.$": "$.workspaceId",
        "workflowError.$": "$.workflowError",
      }),
      resultPath: sfn.JsonPath.DISCARD,
    }).next(new sfn.Fail(this, "GenerationFailed"));

    const catchProps: sfn.CatchProps = { resultPath: "$.workflowError" };

    const planProjectFilesTask = new tasks.LambdaInvoke(this, "PlanProjectFilesTask", {
      lambdaFunction: planProjectFilesFn,
      outputPath: "$.Payload",
    }).addCatch(onFailure, catchProps);

    const generateFileContentTask = new tasks.LambdaInvoke(this, "GenerateFileContentTask", {
      lambdaFunction: generateFileContentFn,
      outputPath: "$.Payload",
    });
    // One Map branch per planned file (ADR 025) — a single file's failure
    // produces an error result for that branch (generate-file-content.ts
    // already catches and returns it) rather than failing the whole
    // generation, so the Map itself needs no additional Catch. Mirrors
    // discovery-service-stack.ts's CollectResources.
    const generateFileContentsMap = new sfn.Map(this, "GenerateFileContents", {
      itemsPath: "$.plannedFiles",
      itemSelector: {
        "file.$": "$$.Map.Item.Value",
        "generatedProjectId.$": "$.generatedProjectId",
        "workspaceId.$": "$.workspaceId",
        "spec.$": "$.spec",
        "s3Bucket.$": "$.s3Bucket",
        "s3Prefix.$": "$.s3Prefix",
        "allPlannedFiles.$": "$.plannedFiles",
      },
      resultPath: "$.fileResults",
      maxConcurrency: 5,
    }).itemProcessor(generateFileContentTask);

    // A random, per-execution key for the validation report (security fix):
    // the validate build runs AI-generated code, so its role can only write
    // under validation-results/ — never to any workspace's artifacts — and
    // can't forge another execution's report without knowing its key.
    const assignValidationResultKey = new sfn.Pass(this, "AssignValidationResultKey", {
      parameters: { key: sfn.JsonPath.format("validation-results/{}.json", sfn.JsonPath.uuid()) },
      resultPath: "$.validationResult",
    });

    const validateBuildTask = new tasks.CodeBuildStartBuild(this, "ValidateGeneratedProjectBuildTask", {
      project: validateProject,
      integrationPattern: sfn.IntegrationPattern.RUN_JOB,
      environmentVariablesOverride: {
        ARTIFACTS_BUCKET: { value: sfn.JsonPath.stringAt("$.s3Bucket") },
        GENERATED_PROJECT_S3_PREFIX: { value: sfn.JsonPath.stringAt("$.s3Prefix") },
        VALIDATION_RESULT_KEY: { value: sfn.JsonPath.stringAt("$.validationResult.key") },
      },
      resultPath: sfn.JsonPath.DISCARD,
    }).addCatch(onFailure, catchProps);

    const validateGeneratedProjectTask = new tasks.LambdaInvoke(this, "ValidateGeneratedProjectTask", {
      lambdaFunction: validateGeneratedProjectFn,
      outputPath: "$.Payload",
    }).addCatch(onFailure, catchProps);

    const storeGeneratedProjectTask = new tasks.LambdaInvoke(this, "StoreGeneratedProjectTask", {
      lambdaFunction: storeGeneratedProjectFn,
      outputPath: "$.Payload",
    }).addCatch(onFailure, catchProps);

    const definition = planProjectFilesTask
      .next(generateFileContentsMap)
      .next(assignValidationResultKey)
      .next(validateBuildTask)
      .next(validateGeneratedProjectTask)
      .next(storeGeneratedProjectTask)
      .next(new sfn.Succeed(this, "GenerationCompleted"));

    const workflowLogGroup = createFunctionLogGroup(this, "GenerationWorkflow", config);
    const workflow = new sfn.StateMachine(this, "GenerationWorkflow", {
      stateMachineName: `zerverless-generation-${config.stage}`,
      definitionBody: sfn.DefinitionBody.fromChainable(definition),
      stateMachineType: sfn.StateMachineType.STANDARD,
      tracingEnabled: true,
      logs: { destination: workflowLogGroup, level: sfn.LogLevel.ERROR },
      timeout: Duration.minutes(10),
    });

    // --- Generation + preview/download handlers ---
    // Only StartGenerationFunction reads GENERATION_WORKFLOW_ARN — it's the
    // only one that calls StartExecution.

    // Critical: the entry point for the paid Bedrock generation pipeline — a
    // silent failure here means a user's "Create" request quietly never runs.
    const startGeneration = createFunction(HANDLERS_DIR, "StartGenerationFunction", "start-generation.ts", {
      critical: true,
    });
    startGeneration.addEnvironment("GENERATION_WORKFLOW_ARN", workflow.stateMachineArn);
    grantTableAccess(startGeneration);
    workflow.grantStartExecution(startGeneration);

    const getGeneratedProject = createFunction(
      HANDLERS_DIR,
      "GetGeneratedProjectFunction",
      "get-generated-project.ts",
    );
    grantTableAccess(getGeneratedProject);

    const getGeneratedFile = createFunction(HANDLERS_DIR, "GetGeneratedFileFunction", "get-generated-file.ts");
    grantTableAccess(getGeneratedFile);
    grantArtifactsAccess(getGeneratedFile);

    const downloadGeneratedProject = createFunction(
      HANDLERS_DIR,
      "DownloadGeneratedProjectFunction",
      "download-generated-project.ts",
      { timeoutSeconds: 60, memoryMb: 512 },
    );
    grantTableAccess(downloadGeneratedProject);
    grantArtifactsAccess(downloadGeneratedProject);

    // Deploy no longer happens here (ADR 027) — Create's "Deploy" button now
    // goes through services/deployment's Change Plan lifecycle, the one and
    // only path into a customer's AWS account (see DeploymentServiceStack).
    // runnerAsset above still only serves GenerationValidateProject.

    // --- HTTP routes ---

    const authorizedRoutes: [string, HttpMethod, NodejsFunction][] = [
      ["/workspaces/{workspaceId}/generation-sessions", HttpMethod.POST, startGenerationSession],
      [
        "/workspaces/{workspaceId}/generation-sessions/{sessionId}/messages",
        HttpMethod.POST,
        sendGenerationMessage,
      ],
      ["/workspaces/{workspaceId}/generation-sessions/{sessionId}", HttpMethod.GET, getGenerationSession],
      [
        "/workspaces/{workspaceId}/generation-sessions/{sessionId}/generate",
        HttpMethod.POST,
        startGeneration,
      ],
      ["/workspaces/{workspaceId}/generated-projects/{generatedProjectId}", HttpMethod.GET, getGeneratedProject],
      [
        "/workspaces/{workspaceId}/generated-projects/{generatedProjectId}/files",
        HttpMethod.GET,
        getGeneratedFile,
      ],
      [
        "/workspaces/{workspaceId}/generated-projects/{generatedProjectId}/download",
        HttpMethod.GET,
        downloadGeneratedProject,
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
