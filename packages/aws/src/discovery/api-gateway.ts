import {
  ApiGatewayV2Client,
  GetApisCommand,
  GetIntegrationsCommand,
  GetRoutesCommand,
} from "@aws-sdk/client-apigatewayv2";
import type { RawApiGatewayResource } from "@zerverless/workload-model";

import type { AwsCredentials } from "../sts.js";

const BARE_LAMBDA_ARN_PATTERN = /^arn:aws[a-z-]*:lambda:[a-z0-9-]+:\d{12}:function:[\w-]+$/;
const WRAPPED_LAMBDA_INTEGRATION_URI_PATTERN =
  /arn:aws[a-z-]*:apigateway:[a-z0-9-]+:lambda:path\/\d{4}-\d{2}-\d{2}\/functions\/(arn:aws[a-z-]*:lambda:[a-z0-9-]+:\d{12}:function:[\w-]+)\/invocations/;

/**
 * AWS_PROXY integrations on an HTTP API (the only kind this collector's
 * routes use) return `IntegrationUri` as the bare Lambda function ARN, not
 * the older `arn:...apigateway:...:lambda:path/.../invocations` wrapper —
 * confirmed against a real deployed HttpApi, not just SDK docs, since this
 * silently produced zero API Gateway → Lambda relationships in Phase 5's
 * first deploy. Both forms are handled since the wrapped one may still
 * appear for other integration types.
 */
export function extractLambdaArn(integrationUri: string | undefined): string | undefined {
  if (!integrationUri) return undefined;
  if (BARE_LAMBDA_ARN_PATTERN.test(integrationUri)) return integrationUri;
  return WRAPPED_LAMBDA_INTEGRATION_URI_PATTERN.exec(integrationUri)?.[1];
}

/** HTTP APIs only (API Gateway v2) — REST/WebSocket APIs are a documented follow-up, not part of this collector. */
export async function collectApiGatewayResources(
  credentials: AwsCredentials,
  region: string,
  accountId: string,
): Promise<RawApiGatewayResource[]> {
  const client = new ApiGatewayV2Client({ region, credentials });
  const resources: RawApiGatewayResource[] = [];
  let nextToken: string | undefined;

  do {
    const page = await client.send(new GetApisCommand({ NextToken: nextToken }));
    for (const api of page.Items ?? []) {
      if (!api.ApiId || !api.Name) continue;

      const [routes, integrations] = await Promise.all([
        client.send(new GetRoutesCommand({ ApiId: api.ApiId })),
        client.send(new GetIntegrationsCommand({ ApiId: api.ApiId })),
      ]);
      const lambdaArnByIntegrationId = new Map<string, string>();
      for (const integration of integrations.Items ?? []) {
        const lambdaArn = extractLambdaArn(integration.IntegrationUri);
        if (integration.IntegrationId && lambdaArn) {
          lambdaArnByIntegrationId.set(integration.IntegrationId, lambdaArn);
        }
      }

      resources.push({
        arn: `arn:aws:apigateway:${region}::/apis/${api.ApiId}`,
        apiId: api.ApiId,
        name: api.Name,
        region,
        accountId,
        tags: api.Tags ?? {},
        protocolType: (api.ProtocolType) ?? "HTTP",
        routes: (routes.Items ?? []).map((route) => {
          const integrationId = route.Target?.replace("integrations/", "");
          return {
            routeKey: route.RouteKey ?? "",
            targetLambdaArn: integrationId
              ? lambdaArnByIntegrationId.get(integrationId)
              : undefined,
            authorizationType: route.AuthorizationType,
          };
        }),
      });
    }
    nextToken = page.NextToken;
  } while (nextToken);

  return resources;
}
