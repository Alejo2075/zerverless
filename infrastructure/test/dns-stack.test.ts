import { App } from "aws-cdk-lib";
import { Template } from "aws-cdk-lib/assertions";
import { describe, expect, it } from "vitest";

import { prodConfig } from "../config/stage.js";
import { DnsStack } from "../src/stacks/dns-stack.js";

describe("DnsStack", () => {
  it("requests the wildcard certificate for app./api./auth.", () => {
    const app = new App();
    const stack = new DnsStack(app, "TestDnsStack", {
      env: { account: "123456789012", region: "us-east-1" },
      config: prodConfig,
    });

    const template = Template.fromStack(stack);

    template.hasResourceProperties("AWS::CertificateManager::Certificate", {
      DomainName: "*.example.com",
      ValidationMethod: "DNS",
    });
  });

  it("declares only the certificate and its DNS validation records — no new hosted zone", () => {
    const app = new App();
    const stack = new DnsStack(app, "TestDnsStack", {
      env: { account: "123456789012", region: "us-east-1" },
      config: prodConfig,
    });

    const template = Template.fromStack(stack);
    const resourceTypes = Object.values(
      template.toJSON().Resources as Record<string, { Type: string }>,
    ).map((resource) => resource.Type);

    expect(resourceTypes).not.toContain("AWS::Route53::HostedZone");
    expect(
      resourceTypes.filter(
        (resourceType) => resourceType === "AWS::CertificateManager::Certificate",
      ),
    ).toHaveLength(1);
  });

  it("throws if instantiated for a stage without config.domain", () => {
    const app = new App();
    const devLikeConfig = { ...prodConfig, domain: undefined };

    expect(
      () =>
        new DnsStack(app, "TestDnsStackNoDomain", {
          env: { account: "123456789012", region: "us-east-1" },
          config: devLikeConfig,
        }),
    ).toThrow(/requires config.domain/);
  });
});
