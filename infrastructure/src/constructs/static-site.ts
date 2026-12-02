import { Duration } from "aws-cdk-lib";
import type { ICertificate } from "aws-cdk-lib/aws-certificatemanager";
import {
  Distribution,
  type ErrorResponse,
  HeadersFrameOption,
  HeadersReferrerPolicy,
  PriceClass,
  ResponseHeadersPolicy,
} from "aws-cdk-lib/aws-cloudfront";
import { S3BucketOrigin } from "aws-cdk-lib/aws-cloudfront-origins";
import { ARecord, RecordTarget, type IHostedZone } from "aws-cdk-lib/aws-route53";
import { CloudFrontTarget } from "aws-cdk-lib/aws-route53-targets";
import { BlockPublicAccess, Bucket, BucketEncryption } from "aws-cdk-lib/aws-s3";
import { BucketDeployment, Source } from "aws-cdk-lib/aws-s3-deployment";
import { Construct } from "constructs";

import type { StageConfig } from "../../config/stage.js";

export interface StaticSiteProps {
  config: StageConfig;
  /**
   * Local build output to upload. Omit when the content is deployed by a
   * separate stack (PlatformAssetsStack), so the URL exists before the
   * build that needs other stacks' outputs.
   */
  assetsPath?: string;
  /**
   * "spa": missing paths (403 and 404 — S3+OAC returns 403 for a missing key,
   * not 404, since ListBucket isn't granted) rewrite to /index.html with a
   * 200, so a client-side router resolves the real route. "static-404":
   * missing paths rewrite to /404.html with a real 404 status — for a
   * multi-page static export where a missing page should genuinely 404
   * (ADR 012).
   */
  notFoundBehavior: "spa" | "static-404";
  /** Only used when config.domain is set (DnsStack). */
  subdomain?: string;
  /** Extra hostnames covered by the same certificate and distribution. */
  additionalDomainNames?: string[];
  hostedZone?: IHostedZone;
  certificate?: ICertificate;
}

/**
 * S3 (private, Origin Access Control only) + CloudFront for one static app
 * (ADR 012).
 */
export class StaticSite extends Construct {
  public readonly url: string;
  public readonly distribution: Distribution;
  public readonly bucket: Bucket;

  constructor(scope: Construct, id: string, props: StaticSiteProps) {
    super(scope, id);
    const {
      config,
      assetsPath,
      notFoundBehavior,
      subdomain,
      additionalDomainNames = [],
      hostedZone,
      certificate,
    } = props;
    const { domain } = config;

    const bucket = (this.bucket = new Bucket(this, "Bucket", {
      encryption: BucketEncryption.S3_MANAGED,
      blockPublicAccess: BlockPublicAccess.BLOCK_ALL,
      enforceSSL: true,
      // Holds only regenerated build output, never hand-edited — no
      // "previous version" worth recovering; a redeploy is the recovery path.
      versioned: false,
      removalPolicy: config.statefulRemovalPolicy,
      autoDeleteObjects: !config.retainData,
    }));

    const errorPagePath = notFoundBehavior === "spa" ? "/index.html" : "/404.html";
    const errorResponseStatus = notFoundBehavior === "spa" ? 200 : 404;
    const errorResponses: ErrorResponse[] = [403, 404].map((httpStatus) => ({
      httpStatus,
      responseHttpStatus: errorResponseStatus,
      responsePagePath: errorPagePath,
    }));

    const useCustomDomain = Boolean(domain && subdomain && hostedZone && certificate);
    const domainName =
      useCustomDomain && domain && subdomain ? `${subdomain}.${domain.zoneName}` : undefined;

    this.distribution = new Distribution(this, "Distribution", {
      defaultBehavior: {
        origin: S3BucketOrigin.withOriginAccessControl(bucket),
        responseHeadersPolicy: new ResponseHeadersPolicy(this, "SecurityHeaders", {
          comment: "Zerverless console security headers",
          securityHeadersBehavior: {
            contentSecurityPolicy: {
              contentSecurityPolicy: buildContentSecurityPolicy(config),
              override: true,
            },
            // The console approves deployments — it must never be framed (clickjacking).
            frameOptions: { frameOption: HeadersFrameOption.DENY, override: true },
            contentTypeOptions: { override: true },
            referrerPolicy: {
              referrerPolicy: HeadersReferrerPolicy.STRICT_ORIGIN_WHEN_CROSS_ORIGIN,
              override: true,
            },
            strictTransportSecurity: {
              accessControlMaxAge: Duration.days(365),
              includeSubdomains: true,
              override: true,
            },
          },
        }),
      },
      defaultRootObject: "index.html",
      errorResponses,
      domainNames: domainName ? [domainName, ...additionalDomainNames] : undefined,
      certificate: useCustomDomain ? certificate : undefined,
      // North America + Europe only — the cheapest price class.
      priceClass: PriceClass.PRICE_CLASS_100,
    });

    if (useCustomDomain && hostedZone && subdomain) {
      new ARecord(this, "AliasRecord", {
        zone: hostedZone,
        recordName: subdomain,
        target: RecordTarget.fromAlias(new CloudFrontTarget(this.distribution)),
      });
    }

    if (assetsPath) {
      new BucketDeployment(this, "Deployment", {
        sources: [Source.asset(assetsPath)],
        destinationBucket: bucket,
        distribution: this.distribution,
      });
    }

    this.url = domainName
      ? `https://${domainName}`
      : `https://${this.distribution.distributionDomainName}`;
  }
}

/**
 * Scripts and styles come only from the console's own origin (Cloudscape
 * injects styles at runtime, hence 'unsafe-inline' for styles only). API and
 * sign-in calls go to API Gateway and Cognito — their AWS domains, or the
 * installation's api./auth. subdomains when a custom domain is configured.
 * Exported for tests.
 */
export function buildContentSecurityPolicy(config: StageConfig): string {
  const connect = ["'self'", "https://*.amazonaws.com", "https://*.amazoncognito.com"];
  if (config.domain) {
    connect.push(`https://${config.domain.apiSubdomain}.${config.domain.zoneName}`);
    connect.push(`https://${config.domain.authSubdomain}.${config.domain.zoneName}`);
  }
  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self' data:",
    `connect-src ${connect.join(" ")}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}
