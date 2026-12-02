import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { App } from "aws-cdk-lib";
import { Match, Template } from "aws-cdk-lib/assertions";
import { describe, expect, it } from "vitest";

import { devConfig, prodConfig } from "../config/stage.js";
import { buildContentSecurityPolicy } from "../src/constructs/static-site.js";
import { DnsStack } from "../src/stacks/dns-stack.js";
import { PlatformAssetsStack } from "../src/stacks/platform-assets-stack.js";
import { PlatformStack } from "../src/stacks/platform-stack.js";

const FIXTURE_ASSETS_PATH = join(
  fileURLToPath(new URL(".", import.meta.url)),
  "fixtures",
  "static-site",
);

function synthPlatformStack() {
  const app = new App();
  const env = { account: "123456789012", region: "us-east-1" };
  const stack = new PlatformStack(app, "TestPlatformStack", {
    env,
    config: devConfig,
  });
  return Template.fromStack(stack);
}

describe("PlatformStack", () => {
  it("creates a private, encrypted, SSL-enforced bucket that isn't versioned", () => {
    const template = synthPlatformStack();

    template.hasResourceProperties("AWS::S3::Bucket", {
      BucketEncryption: { ServerSideEncryptionConfiguration: Match.anyValue() },
      PublicAccessBlockConfiguration: {
        BlockPublicAcls: true,
        BlockPublicPolicy: true,
        IgnorePublicAcls: true,
        RestrictPublicBuckets: true,
      },
      VersioningConfiguration: Match.absent(),
    });
  });

  it("sends security headers: CSP, HSTS, no framing, nosniff", () => {
    const template = synthPlatformStack();

    template.hasResourceProperties("AWS::CloudFront::ResponseHeadersPolicy", {
      ResponseHeadersPolicyConfig: Match.objectLike({
        SecurityHeadersConfig: Match.objectLike({
          ContentSecurityPolicy: Match.objectLike({
            ContentSecurityPolicy: Match.stringLikeRegexp("frame-ancestors 'none'"),
          }),
          FrameOptions: Match.objectLike({ FrameOption: "DENY" }),
          StrictTransportSecurity: Match.objectLike({ AccessControlMaxAgeSec: 31536000 }),
          ContentTypeOptions: Match.objectLike({ Override: true }),
        }),
      }),
    });
    template.hasResourceProperties("AWS::CloudFront::Distribution", {
      DistributionConfig: Match.objectLike({
        DefaultCacheBehavior: Match.objectLike({ ResponseHeadersPolicyId: Match.anyValue() }),
      }),
    });
  });

  it("allows API and sign-in calls to the custom api./auth. domains when configured", () => {
    expect(buildContentSecurityPolicy(prodConfig)).toContain(
      "https://api.example.com https://auth.example.com",
    );
    expect(buildContentSecurityPolicy(devConfig)).not.toContain("example.com");
  });

  it("holds no content itself — PlatformAssetsStack uploads it", () => {
    const template = synthPlatformStack();

    template.resourceCountIs("Custom::CDKBucketDeployment", 0);
  });

  it("serves the bucket through CloudFront via Origin Access Control", () => {
    const template = synthPlatformStack();

    template.resourceCountIs("AWS::CloudFront::OriginAccessControl", 1);
    template.hasResourceProperties("AWS::CloudFront::Distribution", {
      DistributionConfig: Match.objectLike({
        DefaultRootObject: "index.html",
        Origins: Match.arrayWith([Match.objectLike({ OriginAccessControlId: Match.anyValue() })]),
      }),
    });
  });

  it("falls back to /index.html with a 200 for a missing path — SPA client-side routing", () => {
    const template = synthPlatformStack();

    template.hasResourceProperties("AWS::CloudFront::Distribution", {
      DistributionConfig: Match.objectLike({
        CustomErrorResponses: Match.arrayWith([
          Match.objectLike({ ErrorCode: 403, ResponseCode: 200, ResponsePagePath: "/index.html" }),
          Match.objectLike({ ErrorCode: 404, ResponseCode: 200, ResponsePagePath: "/index.html" }),
        ]),
      }),
    });
  });

  it("uses CloudFront's default domain in dev — no custom domain configured", () => {
    const template = synthPlatformStack();

    template.hasResourceProperties("AWS::CloudFront::Distribution", {
      DistributionConfig: Match.objectLike({ Aliases: Match.absent() }),
    });
    template.resourceCountIs("AWS::Route53::RecordSet", 0);
  });

  describe("with a real domain configured (prod)", () => {
    function synthProdPlatformStack() {
      const app = new App();
      const env = { account: "123456789012", region: "us-east-1" };
      const dnsStack = new DnsStack(app, "TestDnsStackProdPlatform", { env, config: prodConfig });
      const stack = new PlatformStack(app, "TestPlatformStackProd", {
        env,
        config: prodConfig,
        hostedZone: dnsStack.hostedZone,
        certificate: dnsStack.certificate,
      });
      return Template.fromStack(stack);
    }

    it("uses app.example.com", () => {
      const template = synthProdPlatformStack();

      template.hasResourceProperties("AWS::CloudFront::Distribution", {
        DistributionConfig: Match.objectLike({ Aliases: ["app.example.com"] }),
      });
      template.resourceCountIs("AWS::Route53::RecordSet", 1);
      template.hasResourceProperties("AWS::Route53::RecordSet", {
        Name: "app.example.com.",
        Type: "A",
      });
    });
  });
});

describe("PlatformAssetsStack", () => {
  it("uploads the build plus a config.json built from other stacks' outputs", () => {
    const app = new App();
    const env = { account: "123456789012", region: "us-east-1" };
    const hosting = new PlatformStack(app, "TestPlatformHosting", { env, config: devConfig });
    const assets = new PlatformAssetsStack(app, "TestPlatformAssets", {
      env,
      assetsPath: FIXTURE_ASSETS_PATH,
      bucket: hosting.bucket,
      distribution: hosting.distribution,
      runtimeConfig: {
        apiBaseUrl: "https://api.example.com",
        userPoolId: "us-east-1_pool",
        userPoolClientId: "client",
        cognitoHostedUiDomain: "https://auth.example.com",
        awsRegion: "us-east-1",
      },
    });

    const template = Template.fromStack(assets);
    template.resourceCountIs("Custom::CDKBucketDeployment", 1);
    const deployment = Object.values(
      template.findResources("Custom::CDKBucketDeployment") as Record<
        string,
        { Properties: { SourceMarkers?: unknown[] } }
      >,
    )[0];
    // One marker map per source: the build directory and config.json.
    expect(deployment?.Properties.SourceMarkers).toHaveLength(2);
  });
});
