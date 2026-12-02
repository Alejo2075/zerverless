import { describe, expect, it } from "vitest";

import {
  assertConnectableRoleArn,
  assertTransition,
  canTransition,
  deriveStatus,
  isDeployable,
  isReadable,
  parseRoleArn,
} from "../src/aws-connection.js";
import type { AwsConnectionCheck } from "../src/aws-connection.js";
import { DomainError } from "../src/errors.js";

const check = (
  id: AwsConnectionCheck["id"],
  status: AwsConnectionCheck["status"],
): AwsConnectionCheck => ({ id, label: id, status });

describe("parseRoleArn", () => {
  it("extracts the account id and role name", () => {
    expect(parseRoleArn("arn:aws:iam::123456789012:role/ZerverlessReadRole-abc")).toEqual({
      accountId: "123456789012",
      roleName: "ZerverlessReadRole-abc",
    });
  });

  it("accepts partition variants such as aws-us-gov", () => {
    expect(parseRoleArn("arn:aws-us-gov:iam::123456789012:role/Foo")?.roleName).toBe("Foo");
  });

  it("returns undefined for anything that is not a role ARN", () => {
    expect(parseRoleArn("arn:aws:iam::123456789012:user/bob")).toBeUndefined();
    expect(parseRoleArn("not-an-arn")).toBeUndefined();
  });
});

describe("assertConnectableRoleArn", () => {
  it("accepts a role created by the Zerverless template", () => {
    expect(
      assertConnectableRoleArn("arn:aws:iam::123456789012:role/ZerverlessReadRole-x", "read")
        .accountId,
    ).toBe("123456789012");
  });

  it("accepts a path-qualified role name", () => {
    expect(
      assertConnectableRoleArn(
        "arn:aws:iam::123456789012:role/some/path/ZerverlessDeploymentRole-x",
        "deployment",
      ).accountId,
    ).toBe("123456789012");
  });

  it("rejects an arbitrary role, so a pasted ARN cannot redirect us at another role", () => {
    expect(() =>
      assertConnectableRoleArn("arn:aws:iam::123456789012:role/OrganizationAdmin", "read"),
    ).toThrow(DomainError);
  });

  it("rejects a deployment role offered where a read role is expected", () => {
    expect(() =>
      assertConnectableRoleArn("arn:aws:iam::123456789012:role/ZerverlessDeploymentRole-x", "read"),
    ).toThrow(/ZerverlessReadRole/);
  });
});

describe("status transitions", () => {
  it("allows the normal setup path", () => {
    expect(canTransition("pending", "validating")).toBe(true);
    expect(canTransition("validating", "connected")).toBe(true);
    expect(canTransition("connected", "validating")).toBe(true);
  });

  it("treats revoked as terminal", () => {
    expect(canTransition("revoked", "validating")).toBe(false);
    expect(() => assertTransition("revoked", "connected")).toThrow(/terminal/);
  });

  it("refuses to jump straight from pending to connected without validating", () => {
    expect(() => assertTransition("pending", "connected")).toThrow(DomainError);
  });
});

describe("deriveStatus", () => {
  it("is connected when everything passes", () => {
    expect(
      deriveStatus([check("assume-read-role", "passed"), check("cdk-bootstrap", "passed")]),
    ).toBe("connected");
  });

  it("only degrades when the failures are all on the deploy side", () => {
    expect(
      deriveStatus([check("assume-read-role", "passed"), check("cdk-bootstrap", "failed")]),
    ).toBe("degraded");
  });

  it("fails when a read-side check fails, even if deploy checks pass", () => {
    expect(
      deriveStatus([check("read-permissions", "failed"), check("cdk-bootstrap", "passed")]),
    ).toBe("failed");
  });

  it("fails when read/deploy separation is broken, since that is a read-side guarantee", () => {
    expect(deriveStatus([check("role-separation", "failed")])).toBe("failed");
  });
});

describe("capability predicates", () => {
  it("treats degraded as readable but never deployable", () => {
    expect(isReadable({ status: "degraded" })).toBe(true);
    expect(isDeployable({ status: "degraded", deploymentRoleArn: "arn:...:role/x" })).toBe(false);
  });

  it("requires a deployment role even when connected", () => {
    expect(isDeployable({ status: "connected", deploymentRoleArn: undefined })).toBe(false);
    expect(isDeployable({ status: "connected", deploymentRoleArn: "arn:...:role/x" })).toBe(true);
  });

  it("treats failed and revoked as neither", () => {
    expect(isReadable({ status: "failed" })).toBe(false);
    expect(isReadable({ status: "revoked" })).toBe(false);
  });
});
