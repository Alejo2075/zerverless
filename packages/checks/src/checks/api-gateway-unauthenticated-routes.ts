import { buildFinding } from "@zerverless/agent";
import type { Finding } from "@zerverless/domain";

import type { Check, CheckContext } from "../check.js";

/**
 * Security check: HTTP API routes with no authorization. Some public
 * endpoints are intentional (webhooks with signature checks, health
 * checks), so confidence is medium and the recommendation says to confirm.
 */
export const apiGatewayUnauthenticatedRoutesCheck: Check = {
  definition: {
    id: "api-gateway-unauthenticated-routes",
    version: "1.0.0",
    category: "security",
    title: "API routes accept unauthenticated requests",
    description:
      "Flags API Gateway HTTP API routes with authorization type NONE (CORS preflight routes excluded). Anyone who knows the URL can call them.",
    supportedResourceTypes: ["api-gateway:api"],
    requiredData: ["resource-config:api-gateway"],
    supportsCorrection: true,
  },
  detect(context: CheckContext): Finding[] {
    const findings: Finding[] = [];
    for (const resource of context.resources) {
      if (resource.service !== "api-gateway") continue;
      const routes = resource.configuration.unauthenticatedRoutes;
      if (!Array.isArray(routes) || routes.length === 0) continue;
      const routeKeys = routes.filter((route): route is string => typeof route === "string");
      if (routeKeys.length === 0) continue;

      findings.push(
        buildFinding({
          workspaceId: context.workspaceId,
          projectId: context.projectId,
          environmentName: context.environmentName,
          source: "optimize",
          type: "opportunity",
          category: "security",
          severity: routeKeys.some((key) => !key.startsWith("GET ")) ? "high" : "medium",
          confidence: "medium",
          evidence: [
            {
              kind: "config",
              summary: `${resource.name} has ${routeKeys.length} route(s) without authorization: ${routeKeys.join(", ")}.`,
            },
          ],
          impact:
            "Unauthenticated routes can be called by anyone with the URL — including write operations if any are exposed.",
          explanation: `${resource.name} (HTTP API) has routes with authorization type NONE.`,
          recommendation:
            "Confirm each route is meant to be public. Otherwise attach a JWT, IAM, or Lambda authorizer; for webhooks, verify the sender's signature in the handler.",
          relatedResources: [resource.arn],
          checkId: "api-gateway-unauthenticated-routes",
          checkVersion: "1.0.0",
        }),
      );
    }
    return findings;
  },
};
