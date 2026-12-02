import type { ApplicationSpecResource } from "@zerverless/domain";

/** Renders one minimal Lambda handler stub for a `lambda`-kind resource. */
export function renderLambdaHandler(resource: ApplicationSpecResource): string {
  return `import type { APIGatewayProxyResultV2 } from "aws-lambda";

/**
 * ${resource.purpose}
 */
export async function handler(): Promise<APIGatewayProxyResultV2> {
  return {
    statusCode: 200,
    body: JSON.stringify({ message: "${resource.logicalName} is not implemented yet." }),
  };
}
`;
}
