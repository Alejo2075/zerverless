import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import {
  COST_EXPLORER_ACTIONS,
  FORBIDDEN_READ_ACTIONS,
  READ_POLICY_ACTIONS,
} from "../customer-templates/read-policy.js";
import {
  renderAwsConnectTemplate,
  synthesizeAwsConnectTemplate,
  TEMPLATE_OUTPUT_PATH,
} from "../customer-templates/synthesize.js";

interface CfnStatement {
  Sid?: string;
  Effect: unknown;
  Action?: string | string[];
  Resource?: string | string[];
  Principal?: { AWS?: string };
  Condition?: Record<string, Record<string, unknown>>;
}

interface CfnRoleResource {
  Type: string;
  Properties: {
    RoleName: unknown;
    AssumeRolePolicyDocument: { Statement: CfnStatement[] };
    Policies: { PolicyName: string; PolicyDocument: { Statement: CfnStatement[] } }[];
  };
}

const template = synthesizeAwsConnectTemplate();
const resources = template.Resources as Record<string, CfnRoleResource>;

const roles = Object.values(resources).filter((r) => r.Type === "AWS::IAM::Role");
const readRole = roles.find((r) => JSON.stringify(r.Properties.RoleName).includes("ReadRole"));
const deployRole = roles.find((r) =>
  JSON.stringify(r.Properties.RoleName).includes("DeploymentRole"),
);

const actionsOf = (role: CfnRoleResource): string[] =>
  role.Properties.Policies.flatMap((policy) =>
    policy.PolicyDocument.Statement.flatMap((statement) =>
      typeof statement.Action === "string" ? [statement.Action] : (statement.Action ?? []),
    ),
  );

describe("customer connect template", () => {
  it("creates exactly the two roles ADR 014 describes and nothing else", () => {
    expect(roles).toHaveLength(2);
    expect(Object.values(resources).every((r) => r.Type === "AWS::IAM::Role")).toBe(true);
    expect(readRole).toBeDefined();
    expect(deployRole).toBeDefined();
  });

  it("declares every parameter the launch URL pre-fills", () => {
    expect(Object.keys(template.Parameters as Record<string, unknown>).sort()).toEqual([
      "BootstrapQualifier",
      "ConnectionSuffix",
      "EnableCostExplorer",
      "ExternalId",
      "ZerverlessAccountId",
      "ZerverlessStage",
    ]);
  });

  it("marks the external ID noEcho so it never appears in console output", () => {
    const parameters = template.Parameters as Record<string, { NoEcho?: boolean } | undefined>;
    expect(parameters.ExternalId?.NoEcho).toBe(true);
  });
});

describe("trust policies", () => {
  const trustStatement = (role: CfnRoleResource | undefined): CfnStatement => {
    const statements = role?.Properties.AssumeRolePolicyDocument.Statement ?? [];
    expect(statements).toHaveLength(1);
    return statements[0] as CfnStatement;
  };

  it("requires both the external ID and the principal ARN prefix on the read role", () => {
    const statement = trustStatement(readRole);
    expect(statement.Condition?.StringEquals).toHaveProperty("sts:ExternalId");
    expect(JSON.stringify(statement.Condition?.ArnLike)).toContain("zerverless-connect-");
  });

  it("requires the same two conditions on the deployment role", () => {
    const statement = trustStatement(deployRole);
    expect(statement.Condition?.StringEquals).toHaveProperty("sts:ExternalId");
    expect(JSON.stringify(statement.Condition?.ArnLike)).toContain("zerverless-deploy-");
  });

  it("uses different principal prefixes for the two roles, which is what separates them", () => {
    const read = JSON.stringify(trustStatement(readRole).Condition?.ArnLike);
    const deploy = JSON.stringify(trustStatement(deployRole).Condition?.ArnLike);
    expect(read).not.toBe(deploy);
    expect(read).not.toContain("zerverless-deploy-");
    expect(deploy).not.toContain("zerverless-connect-");
  });

  it("never trusts a bare account root without conditions", () => {
    for (const role of roles) {
      for (const statement of role.Properties.AssumeRolePolicyDocument.Statement) {
        expect(statement.Condition).toBeDefined();
      }
    }
  });

  it("trusts the validation prefix on both roles, the one deliberate exception (ADR 014 Amendment)", () => {
    const read = JSON.stringify(trustStatement(readRole).Condition?.ArnLike);
    const deploy = JSON.stringify(trustStatement(deployRole).Condition?.ArnLike);
    expect(read).toContain("zerverless-validate-");
    expect(deploy).toContain("zerverless-validate-");
  });

  it("grants each role exactly two trusted principal prefixes, not an open-ended list", () => {
    for (const role of [readRole, deployRole] as const) {
      const arnLike = trustStatement(role).Condition?.ArnLike as
        { "aws:PrincipalArn": unknown[] } | undefined;
      expect(arnLike?.["aws:PrincipalArn"]).toHaveLength(2);
    }
  });
});

describe("read role permissions", () => {
  it("grants exactly the enumerated read actions", () => {
    expect(actionsOf(readRole as CfnRoleResource)).toEqual([
      ...READ_POLICY_ACTIONS,
      ...COST_EXPLORER_ACTIONS,
    ]);
  });

  it("grants no data-plane read of customer content", () => {
    const granted = actionsOf(readRole as CfnRoleResource);
    for (const forbidden of FORBIDDEN_READ_ACTIONS) {
      expect(granted).not.toContain(forbidden);
    }
  });

  it("uses no wildcard actions, which would silently reintroduce data-plane reads", () => {
    for (const action of actionsOf(readRole as CfnRoleResource)) {
      expect(action).not.toContain("*");
    }
  });

  it("cannot assume any role, so it cannot reach the deployment role", () => {
    expect(actionsOf(readRole as CfnRoleResource)).not.toContain("sts:AssumeRole");
  });

  it("gates Cost Explorer behind a condition rather than granting it outright", () => {
    const statement = (
      readRole as CfnRoleResource
    ).Properties.Policies[0]?.PolicyDocument.Statement.find(
      (s) => s.Sid === "ZerverlessCostExplorer",
    );
    expect(JSON.stringify(statement?.Effect)).toContain("Fn::If");
  });
});

describe("deployment role permissions", () => {
  it("carries no deployment permissions of its own, only bootstrap delegation (ADR 015)", () => {
    const actions = actionsOf(deployRole as CfnRoleResource);
    expect(actions).toContain("sts:AssumeRole");
    expect(actions.filter((action) => action.startsWith("cloudformation:"))).not.toContain(
      "cloudformation:CreateStack",
    );
    expect(actions).not.toContain("iam:PassRole");
    expect(actions).not.toContain("iam:CreateRole");
  });

  it("scopes assume-role to the customer's CDK bootstrap roles in their own account", () => {
    const statement = (
      deployRole as CfnRoleResource
    ).Properties.Policies[0]?.PolicyDocument.Statement.find(
      (s) => s.Sid === "AssumeCdkBootstrapRoles",
    );
    const resource = JSON.stringify(statement?.Resource);
    expect(resource).toContain("role/cdk-");
    expect(resource).toContain("AWS::AccountId");
  });

  it("can read the bootstrap version parameter, so validation can report a missing bootstrap", () => {
    expect(actionsOf(deployRole as CfnRoleResource)).toContain("ssm:GetParameter");
  });
});

describe("published artifact", () => {
  it("matches the committed file in customer-templates/published", () => {
    const committed = readFileSync(TEMPLATE_OUTPUT_PATH, "utf8");
    expect(committed).toBe(renderAwsConnectTemplate());
  });
});
