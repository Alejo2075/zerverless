import { Stack, type StackProps } from "aws-cdk-lib";
import { Certificate, CertificateValidation } from "aws-cdk-lib/aws-certificatemanager";
import { HostedZone, type IHostedZone } from "aws-cdk-lib/aws-route53";
import type { Construct } from "constructs";

import type { StageConfig } from "../../config/stage.js";

export interface DnsStackProps extends StackProps {
  config: StageConfig;
}

/**
 * Only instantiated for stages with a real, owned domain configured (see
 * StageConfig.domain). Imports the existing hosted zone (managed outside this
 * app) and provisions the wildcard certificate used by app./api./auth.
 */
export class DnsStack extends Stack {
  public readonly hostedZone: IHostedZone;
  public readonly certificate: Certificate;

  constructor(scope: Construct, id: string, props: DnsStackProps) {
    super(scope, id, props);
    const { domain } = props.config;
    if (!domain) {
      throw new Error(`DnsStack requires config.domain (stage "${props.config.stage}" has none).`);
    }

    this.hostedZone = HostedZone.fromHostedZoneAttributes(this, "Zone", {
      hostedZoneId: domain.hostedZoneId,
      zoneName: domain.zoneName,
    });

    // Covers app./api./auth. — the one-level product subdomains. Cognito
    // custom domains require the certificate
    // to be in us-east-1 regardless of the User Pool's own region; both stages
    // already deploy to us-east-1, so no cross-region stack is needed.
    this.certificate = new Certificate(this, "WildcardCertificate", {
      domainName: `*.${domain.zoneName}`,
      validation: CertificateValidation.fromDns(this.hostedZone),
    });
  }
}
