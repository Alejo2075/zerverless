import { CfnOutput, Stack, type StackProps } from "aws-cdk-lib";
import type { ICertificate } from "aws-cdk-lib/aws-certificatemanager";
import type { Distribution } from "aws-cdk-lib/aws-cloudfront";
import type { IHostedZone } from "aws-cdk-lib/aws-route53";
import type { Bucket } from "aws-cdk-lib/aws-s3";
import type { Construct } from "constructs";

import type { StageConfig } from "../../config/stage.js";
import { StaticSite } from "../constructs/static-site.js";

export interface PlatformStackProps extends StackProps {
  config: StageConfig;
  /** Only provided when `config.domain` is set (DnsStack). */
  hostedZone?: IHostedZone;
  certificate?: ICertificate;
}

/**
 * Hosting for apps/platform (ADR 012) — bucket and CloudFront only, no
 * content. Deployed first so its URL can feed Cognito's callback URLs and
 * the API's CORS; PlatformAssetsStack uploads the build and its
 * config.json afterwards (ADR 036). A Vite SPA with client-side routing, so
 * missing paths fall back to /index.html.
 */
export class PlatformStack extends Stack {
  public readonly url: string;
  public readonly bucket: Bucket;
  public readonly distribution: Distribution;

  constructor(scope: Construct, id: string, props: PlatformStackProps) {
    super(scope, id, props);
    const { config, hostedZone, certificate } = props;

    const site = new StaticSite(this, "Platform", {
      config,
      notFoundBehavior: "spa",
      subdomain: config.domain?.platformSubdomain,
      hostedZone,
      certificate,
    });

    this.url = site.url;
    this.bucket = site.bucket;
    this.distribution = site.distribution;
    new CfnOutput(this, "PlatformUrl", { value: site.url });
  }
}
