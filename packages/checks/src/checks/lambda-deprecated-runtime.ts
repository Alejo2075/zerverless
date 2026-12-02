import { buildFinding } from "@zerverless/agent";
import type { Finding } from "@zerverless/domain";

import type { Check, CheckContext } from "../check.js";

/**
 * Lambda runtimes AWS has deprecated (no more security patches). Keep in
 * sync with https://docs.aws.amazon.com/lambda/latest/dg/lambda-runtimes.html
 * — add a runtime once its deprecation date has passed.
 */
export const DEPRECATED_LAMBDA_RUNTIMES: ReadonlySet<string> = new Set([
  "nodejs",
  "nodejs4.3",
  "nodejs4.3-edge",
  "nodejs6.10",
  "nodejs8.10",
  "nodejs10.x",
  "nodejs12.x",
  "nodejs14.x",
  "nodejs16.x",
  "nodejs18.x",
  "nodejs20.x",
  "python2.7",
  "python3.6",
  "python3.7",
  "python3.8",
  "python3.9",
  "java8",
  "dotnetcore1.0",
  "dotnetcore2.0",
  "dotnetcore2.1",
  "dotnetcore3.1",
  "dotnet5.0",
  "dotnet6",
  "dotnet7",
  "ruby2.5",
  "ruby2.7",
  "ruby3.2",
  "go1.x",
  "provided",
]);

/** Security check: functions on a deprecated runtime no longer receive security patches. */
export const lambdaDeprecatedRuntimeCheck: Check = {
  definition: {
    id: "lambda-deprecated-runtime",
    version: "1.0.0",
    category: "security",
    title: "Lambda function uses a deprecated runtime",
    description:
      "Flags Lambda functions on runtimes AWS has deprecated. Deprecated runtimes stop receiving security patches, and AWS eventually blocks creating and then updating functions that use them.",
    supportedResourceTypes: ["lambda:function"],
    requiredData: ["resource-config:lambda"],
    supportsCorrection: true,
  },
  detect(context: CheckContext): Finding[] {
    const findings: Finding[] = [];
    for (const resource of context.resources) {
      if (resource.service !== "lambda") continue;
      const runtime = resource.configuration.runtime;
      if (typeof runtime !== "string" || !DEPRECATED_LAMBDA_RUNTIMES.has(runtime)) continue;

      findings.push(
        buildFinding({
          workspaceId: context.workspaceId,
          projectId: context.projectId,
          environmentName: context.environmentName,
          source: "optimize",
          type: "opportunity",
          category: "security",
          severity: "high",
          confidence: "high",
          evidence: [
            {
              kind: "config",
              summary: `${resource.name} runs on ${runtime}, which AWS has deprecated.`,
            },
          ],
          impact:
            "The runtime no longer receives security patches, and AWS will block updates to functions that keep using it.",
          explanation: `${resource.name} (Lambda) uses the deprecated runtime ${runtime}.`,
          recommendation:
            "Upgrade to a supported runtime (for Node.js, nodejs22.x or later), run the function's tests, and redeploy.",
          relatedResources: [resource.arn],
          checkId: "lambda-deprecated-runtime",
          checkVersion: "1.0.0",
        }),
      );
    }
    return findings;
  },
};
