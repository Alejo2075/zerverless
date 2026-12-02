#!/usr/bin/env node
import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { App, Tags } from "aws-cdk-lib";

import { loadStageConfig } from "../config/stage.js";
import { ApiStack } from "../src/stacks/api-stack.js";
import { ConnectionsServiceStack } from "../src/stacks/connections-service-stack.js";
import { DataStack } from "../src/stacks/data-stack.js";
import { DeploymentServiceStack } from "../src/stacks/deployment-service-stack.js";
import { DiscoveryServiceStack } from "../src/stacks/discovery-service-stack.js";
import { DnsStack } from "../src/stacks/dns-stack.js";
import { EventsStack } from "../src/stacks/events-stack.js";
import { FoundationStack } from "../src/stacks/foundation-stack.js";
import { GenerationServiceStack } from "../src/stacks/generation-service-stack.js";
import { IdentityServiceStack } from "../src/stacks/identity-service-stack.js";
import { IdentityStack } from "../src/stacks/identity-stack.js";
import { InsightsServiceStack } from "../src/stacks/insights-service-stack.js";
import { PlatformAssetsStack } from "../src/stacks/platform-assets-stack.js";
import { PlatformStack } from "../src/stacks/platform-stack.js";

const REPO_ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..", "..");

/**
 * PlatformAssetsStack's BucketDeployment needs real build output on disk at
 * synth time (ADR 012). Fail with a clear message pointing at the fix,
 * instead of BucketDeployment's opaque "asset directory not found" error.
 */
function resolveAssetsPath(...relativeParts: string[]): string {
  const assetsPath = join(REPO_ROOT, ...relativeParts);
  if (!existsSync(assetsPath)) {
    throw new Error(
      `Missing build output at ${assetsPath} — run "pnpm build" at the repo root before synth/deploy.`,
    );
  }
  return assetsPath;
}

const app = new App();
// Installation settings come from zerverless.config.json (ADR 036);
// `--context config=<path>` points at a different file.
const config = loadStageConfig(
  app.node.tryGetContext("stage"),
  app.node.tryGetContext("config") as string | undefined,
);
if (!config.account) {
  throw new Error(
    `No AWS account for stage "${config.stage}" — set it in zerverless.config.json or export CDK_DEFAULT_ACCOUNT.`,
  );
}

const env = { account: config.account, region: config.region };
const common = { env, terminationProtection: config.terminationProtection, config };

new FoundationStack(app, `zerverless-foundation-${config.stage}`, common);

const dataStack = new DataStack(app, `zerverless-data-${config.stage}`, common);

// Only stages with a real, owned domain get one — others stay on AWS's
// auto-generated domains (see StageConfig.domain).
const dnsStack = config.domain
  ? new DnsStack(app, `zerverless-dns-${config.stage}`, common)
  : undefined;

// Hosting first (no content), so its URL can feed Cognito's OAuth callbacks
// and the API's CORS. The build and config.json go up last, in
// PlatformAssetsStack, once every endpoint exists (ADR 036).
const platformStack = new PlatformStack(app, `zerverless-platform-${config.stage}`, {
  ...common,
  hostedZone: dnsStack?.hostedZone,
  certificate: dnsStack?.certificate,
});

const identityStack = new IdentityStack(app, `zerverless-identity-${config.stage}`, {
  ...common,
  table: dataStack.table,
  platformUrl: platformStack.url,
  hostedZone: dnsStack?.hostedZone,
  certificate: dnsStack?.certificate,
});

const apiStack = new ApiStack(app, `zerverless-api-${config.stage}`, {
  ...common,
  userPool: identityStack.userPool,
  userPoolClient: identityStack.userPoolClient,
  platformUrl: platformStack.url,
  hostedZone: dnsStack?.hostedZone,
  certificate: dnsStack?.certificate,
});

const eventsStack = new EventsStack(app, `zerverless-events-${config.stage}`, common);

const serviceProps = {
  ...common,
  table: dataStack.table,
  httpApi: apiStack.httpApi,
  authorizer: apiStack.authorizer,
  eventBus: eventsStack.eventBus,
};

new IdentityServiceStack(app, `zerverless-identity-service-${config.stage}`, {
  ...serviceProps,
  userPool: identityStack.userPool,
  userPoolClient: identityStack.userPoolClient,
  platformUrl: platformStack.url,
  hostedZone: dnsStack?.hostedZone,
});

// Publishes the customer connection template to its own public S3 bucket
// (ADR 014 Amendment 2). The trusted principal is this installation's account.
new ConnectionsServiceStack(app, `zerverless-connections-service-${config.stage}`, {
  ...serviceProps,
  zerverlessAccountId: config.account,
});

// Discover: the DiscoveryWorkflow state machine plus its HTTP API.
new DiscoveryServiceStack(app, `zerverless-discovery-service-${config.stage}`, serviceProps);

// Create: chat-driven generation (ADR 021/025/026).
const generationServiceStack = new GenerationServiceStack(
  app,
  `zerverless-generation-service-${config.stage}`,
  serviceProps,
);

// Deploy: the Change Plan lifecycle (ADR 005/027) — the only path into a
// connected AWS account for Create, Operate, and Optimize alike.
new DeploymentServiceStack(app, `zerverless-deployment-service-${config.stage}`, {
  ...serviceProps,
  artifactsBucket: generationServiceStack.artifactsBucket,
});

// Operate + Optimize: one service, one shared Finding entity (ADR 029).
// Never assumes a deploy role — corrections reach services/deployment only
// through the EventBridge handoff (ADR 034).
new InsightsServiceStack(app, `zerverless-insights-service-${config.stage}`, serviceProps);

new PlatformAssetsStack(app, `zerverless-platform-assets-${config.stage}`, {
  env,
  terminationProtection: config.terminationProtection,
  assetsPath: resolveAssetsPath("apps", "platform", "dist"),
  bucket: platformStack.bucket,
  distribution: platformStack.distribution,
  runtimeConfig: {
    apiBaseUrl: apiStack.apiUrl,
    userPoolId: identityStack.userPool.userPoolId,
    userPoolClientId: identityStack.userPoolClient.userPoolClientId,
    cognitoHostedUiDomain: identityStack.hostedUiBaseUrl,
    awsRegion: config.region,
  },
});

Tags.of(app).add("Project", "zerverless");
Tags.of(app).add("Stage", config.stage);
Tags.of(app).add("ManagedBy", "aws-cdk");

app.synth();
