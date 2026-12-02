import type { ApplicationSpec, ApplicationSpecResource } from "@zerverless/domain";

import { toKebabCase, toPascalCase } from "../naming.js";

interface ConstructRender {
  /** CDK construct classes this resource needs, per import source module. */
  imports: Record<string, string[]>;
  code: string;
}

function renderResource(resource: ApplicationSpecResource): ConstructRender {
  const id = toPascalCase(resource.logicalName);
  switch (resource.service) {
    case "dynamodb":
      return {
        imports: { "aws-cdk-lib/aws-dynamodb": ["AttributeType", "BillingMode", "Table", "TableEncryption"] },
        code: `    // ${resource.purpose}
    const ${id} = new Table(this, "${id}", {
      partitionKey: { name: "pk", type: AttributeType.STRING },
      billingMode: BillingMode.PAY_PER_REQUEST,
      encryption: TableEncryption.AWS_MANAGED,
      removalPolicy: RemovalPolicy.DESTROY,
    });`,
      };
    case "s3":
      return {
        imports: { "aws-cdk-lib/aws-s3": ["BlockPublicAccess", "Bucket", "BucketEncryption"] },
        code: `    // ${resource.purpose}
    const ${id} = new Bucket(this, "${id}", {
      encryption: BucketEncryption.S3_MANAGED,
      blockPublicAccess: BlockPublicAccess.BLOCK_ALL,
      enforceSSL: true,
      removalPolicy: RemovalPolicy.DESTROY,
      autoDeleteObjects: true,
    });`,
      };
    case "sqs":
      return {
        imports: { "aws-cdk-lib/aws-sqs": ["Queue", "QueueEncryption"] },
        code: `    // ${resource.purpose}
    const ${id} = new Queue(this, "${id}", { encryption: QueueEncryption.SQS_MANAGED });`,
      };
    case "sns":
      return {
        imports: { "aws-cdk-lib/aws-sns": ["Topic"] },
        code: `    // ${resource.purpose}
    const ${id} = new Topic(this, "${id}");`,
      };
    case "eventbridge":
      return {
        imports: { "aws-cdk-lib/aws-events": ["EventBus"] },
        code: `    // ${resource.purpose}
    const ${id} = new EventBus(this, "${id}");`,
      };
    case "cognito":
      return {
        imports: { "aws-cdk-lib/aws-cognito": ["UserPool"] },
        code: `    // ${resource.purpose}
    const ${id} = new UserPool(this, "${id}");`,
      };
    case "api-gateway":
      return {
        imports: { "aws-cdk-lib/aws-apigatewayv2": ["HttpApi"] },
        code: `    // ${resource.purpose}
    const ${id} = new HttpApi(this, "${id}");`,
      };
    case "lambda":
      return {
        imports: {
          "aws-cdk-lib/aws-lambda": ["Architecture", "Runtime", "Tracing"],
          "aws-cdk-lib/aws-lambda-nodejs": ["NodejsFunction"],
        },
        code: `    // ${resource.purpose}
    const ${id} = new NodejsFunction(this, "${id}", {
      entry: "src/handlers/${toKebabCase(resource.logicalName)}.ts",
      runtime: Runtime.NODEJS_22_X,
      architecture: Architecture.ARM_64,
      tracing: Tracing.ACTIVE,
    });`,
      };
    case "step-functions":
    case "cloudwatch":
    default:
      return {
        imports: {},
        code: `    // TODO: ${id} (${resource.service}) — ${resource.purpose}`,
      };
  }
}

function mergeImports(all: Record<string, string[]>[]): Record<string, string[]> {
  const merged: Record<string, Set<string>> = {};
  for (const imports of all) {
    for (const [source, names] of Object.entries(imports)) {
      const set = merged[source] ?? new Set<string>();
      for (const name of names) set.add(name);
      merged[source] = set;
    }
  }
  return Object.fromEntries(
    Object.entries(merged).map(([source, names]) => [source, [...names].sort()]),
  );
}

/** Renders one CDK stack containing every resource in the spec. */
export function renderCdkStack(spec: ApplicationSpec): string {
  const rendered = spec.resources.map(renderResource);
  const imports = mergeImports([{ "aws-cdk-lib": ["RemovalPolicy", "Stack"] }, ...rendered.map((r) => r.imports)]);
  const importLines = Object.entries(imports)
    .map(([source, names]) => `import { ${names.join(", ")} } from "${source}";`)
    .join("\n");
  const constructBlocks = rendered.map((r) => r.code).join("\n\n");

  return `${importLines}
import type { Construct } from "constructs";

/**
 * ${spec.summary}
 */
export class AppStack extends Stack {
  constructor(scope: Construct, id: string) {
    super(scope, id);

${constructBlocks}
  }
}
`;
}
