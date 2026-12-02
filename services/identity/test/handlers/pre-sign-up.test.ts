import type { WorkspaceInvitation } from "@zerverless/domain";
import { InMemoryTable } from "@zerverless/testing";
import type { PreSignUpTriggerEvent } from "aws-lambda";
import { beforeEach, describe, expect, it } from "vitest";

import { createPreSignUpHandler } from "../../src/handlers/pre-sign-up.js";
import { InvitationRepository } from "../../src/repositories/invitation-repository.js";

function signUpEvent(email: string): PreSignUpTriggerEvent {
  return {
    version: "1",
    region: "us-east-1",
    userPoolId: "pool",
    userName: "user",
    callerContext: { awsSdkVersion: "3", clientId: "client" },
    triggerSource: "PreSignUp_SignUp",
    request: { userAttributes: { email } },
    response: { autoConfirmUser: false, autoVerifyEmail: false, autoVerifyPhone: false },
  };
}

function invitation(overrides: Partial<WorkspaceInvitation> = {}): WorkspaceInvitation {
  return {
    id: "inv_1",
    workspaceId: "ws_1",
    email: "invitee@other.com",
    role: "member",
    invitedBy: "owner",
    status: "pending",
    createdAt: "2026-11-30T00:00:00.000Z",
    expiresAt: "2026-12-07T00:00:00.000Z",
    ...overrides,
  };
}

describe("pre-sign-up handler", () => {
  let invitations: InvitationRepository;
  const now = () => new Date("2026-12-01T00:00:00.000Z");
  const policy = {
    mode: "invite-only" as const,
    adminEmails: ["admin@example.com"],
    allowedEmailDomains: ["example.com"],
  };

  beforeEach(() => {
    invitations = new InvitationRepository(new InMemoryTable());
  });

  it("allows anyone in open mode", async () => {
    const handler = createPreSignUpHandler({
      invitations,
      policy: { ...policy, mode: "open" },
      now,
    });
    await expect(handler(signUpEvent("stranger@nowhere.com"))).resolves.toBeDefined();
  });

  it("allows an admin email regardless of case", async () => {
    const handler = createPreSignUpHandler({
      invitations,
      policy: { ...policy, allowedEmailDomains: [] },
      now,
    });
    await expect(handler(signUpEvent("Admin@Example.com"))).resolves.toBeDefined();
  });

  it("allows an email from an allowed domain", async () => {
    const handler = createPreSignUpHandler({ invitations, policy, now });
    await expect(handler(signUpEvent("dev@example.com"))).resolves.toBeDefined();
  });

  it("allows an email with a pending, unexpired invitation", async () => {
    await invitations.create(invitation());
    const handler = createPreSignUpHandler({ invitations, policy, now });
    await expect(handler(signUpEvent("invitee@other.com"))).resolves.toBeDefined();
  });

  it("rejects an email whose only invitation has expired", async () => {
    await invitations.create(invitation({ expiresAt: "2026-11-30T12:00:00.000Z" }));
    const handler = createPreSignUpHandler({ invitations, policy, now });
    await expect(handler(signUpEvent("invitee@other.com"))).rejects.toThrow(/by invitation only/);
  });

  it("allows users created by an AWS administrator", async () => {
    const handler = createPreSignUpHandler({ invitations, policy, now });
    const event = {
      ...signUpEvent("stranger@nowhere.com"),
      triggerSource: "PreSignUp_AdminCreateUser" as const,
    };
    await expect(handler(event)).resolves.toBeDefined();
  });

  it("rejects everyone else", async () => {
    const handler = createPreSignUpHandler({ invitations, policy, now });
    await expect(handler(signUpEvent("stranger@nowhere.com"))).rejects.toThrow(
      /by invitation only/,
    );
  });
});
