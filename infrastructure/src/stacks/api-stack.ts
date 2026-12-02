import { Stack, type StackProps } from "aws-cdk-lib";
import { CorsHttpMethod, DomainName, HttpApi } from "aws-cdk-lib/aws-apigatewayv2";
import { HttpJwtAuthorizer } from "aws-cdk-lib/aws-apigatewayv2-authorizers";
import type { ICertificate } from "aws-cdk-lib/aws-certificatemanager";
import type { UserPool, UserPoolClient } from "aws-cdk-lib/aws-cognito";
import { ARecord, RecordTarget, type IHostedZone } from "aws-cdk-lib/aws-route53";
import { ApiGatewayv2DomainProperties } from "aws-cdk-lib/aws-route53-targets";
import { StringParameter } from "aws-cdk-lib/aws-ssm";
import type { Construct } from "constructs";

import type { StageConfig } from "../../config/stage.js";

export interface ApiStackProps extends StackProps {
  config: StageConfig;
  userPool: UserPool;
  userPoolClient: UserPoolClient;
  /** apps/platform's URL — the only browser origin besides config.localDevOrigins. */
  platformUrl: string;
  /** Only provided when `config.domain` is set (DnsStack). */
  hostedZone?: IHostedZone;
  certificate?: ICertificate;
}

/**
 * The single public API Gateway (docs/architecture.md): each backend service
 * attaches its own routes to this shared HttpApi via the exported `httpApi`
 * and `authorizer` constructs. services/identity is the first consumer
 * (identity-service-stack.ts); every later service reuses the same seam.
 */
export class ApiStack extends Stack {
  public readonly httpApi: HttpApi;
  public readonly authorizer: HttpJwtAuthorizer;
  /** Public base URL of the API — written into apps/platform's config.json. */
  public readonly apiUrl: string;

  constructor(scope: Construct, id: string, props: ApiStackProps) {
    super(scope, id, props);
    const { config, userPool, userPoolClient, platformUrl, hostedZone, certificate } = props;
    const { domain } = config;

    // api.<zone> on stages with a real domain configured; AWS's
    // auto-generated *.execute-api.amazonaws.com otherwise — same split as
    // IdentityStack's Hosted UI domain.
    const domainMapping =
      domain && hostedZone && certificate
        ? new DomainName(this, "ApiDomainName", {
            domainName: `${domain.apiSubdomain}.${domain.zoneName}`,
            certificate,
          })
        : undefined;

    this.httpApi = new HttpApi(this, "PublicApi", {
      apiName: `zerverless-api-${config.stage}`,
      corsPreflight: {
        allowOrigins: [platformUrl, ...config.localDevOrigins],
        allowMethods: [
          CorsHttpMethod.GET,
          CorsHttpMethod.POST,
          CorsHttpMethod.PUT,
          CorsHttpMethod.DELETE,
          CorsHttpMethod.OPTIONS,
        ],
        allowHeaders: ["authorization", "content-type", "x-correlation-id"],
      },
      defaultDomainMapping: domainMapping ? { domainName: domainMapping } : undefined,
    });

    if (domainMapping && domain && hostedZone) {
      new ARecord(this, "ApiDomainAliasRecord", {
        zone: hostedZone,
        recordName: domain.apiSubdomain,
        target: RecordTarget.fromAlias(
          new ApiGatewayv2DomainProperties(
            domainMapping.regionalDomainName,
            domainMapping.regionalHostedZoneId,
          ),
        ),
      });
    }

    this.authorizer = new HttpJwtAuthorizer(
      "UserPoolAuthorizer",
      `https://cognito-idp.${this.region}.amazonaws.com/${userPool.userPoolId}`,
      { jwtAudience: [userPoolClient.userPoolClientId] },
    );

    this.apiUrl = domainMapping ? `https://${domainMapping.name}` : this.httpApi.apiEndpoint;

    new StringParameter(this, "ApiEndpointParameter", {
      parameterName: `/zerverless/${config.stage}/api/endpoint`,
      stringValue: this.apiUrl,
    });
  }
}
