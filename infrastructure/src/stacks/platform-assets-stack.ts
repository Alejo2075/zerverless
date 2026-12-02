import { Stack, type StackProps } from "aws-cdk-lib";
import type { Distribution } from "aws-cdk-lib/aws-cloudfront";
import type { Bucket } from "aws-cdk-lib/aws-s3";
import { BucketDeployment, Source } from "aws-cdk-lib/aws-s3-deployment";
import type { Construct } from "constructs";

/** Shape of `/config.json` — must match apps/platform/src/lib/env.ts's `Env`. */
export interface PlatformRuntimeConfig {
  apiBaseUrl: string;
  userPoolId: string;
  userPoolClientId: string;
  cognitoHostedUiDomain: string;
  awsRegion: string;
}

export interface PlatformAssetsStackProps extends StackProps {
  /** apps/platform's Vite build output (`apps/platform/dist`) — a fixture in tests. */
  assetsPath: string;
  bucket: Bucket;
  distribution: Distribution;
  runtimeConfig: PlatformRuntimeConfig;
}

/**
 * Uploads apps/platform's build plus a deploy-time `/config.json` (ADR 036).
 * The build itself is installation-agnostic: endpoints come from other
 * stacks' outputs, resolved by CloudFormation, so one build works for any
 * account, region, or domain — no per-stage .env files, no second deploy.
 */
export class PlatformAssetsStack extends Stack {
  constructor(scope: Construct, id: string, props: PlatformAssetsStackProps) {
    super(scope, id, props);
    const { assetsPath, bucket, distribution, runtimeConfig } = props;

    new BucketDeployment(this, "Deployment", {
      sources: [Source.asset(assetsPath), Source.jsonData("config.json", runtimeConfig)],
      destinationBucket: bucket,
      distribution,
    });
  }
}
