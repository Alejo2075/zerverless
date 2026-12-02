import { createDocumentClient, Table } from "@zerverless/aws";
import { loadPreSignUpEnv, type SignUpPolicy } from "@zerverless/config";
import { isInvitationExpired } from "@zerverless/domain";
import type { PreSignUpTriggerEvent } from "aws-lambda";

import { InvitationRepository } from "../repositories/invitation-repository.js";

interface Deps {
  invitations: Pick<InvitationRepository, "findPendingByEmail">;
  policy: SignUpPolicy;
  now?: () => Date;
}

/**
 * Self-hosted sign-up gate (ADR 036). In "invite-only" mode an email may
 * create an account only if it is an installation admin, belongs to an
 * allowed domain, or has a pending, unexpired workspace invitation — the
 * invitation itself is then granted by PostConfirmation. Throwing here is
 * how Cognito rejects a sign-up; the message is shown on the Hosted UI.
 */
export function createPreSignUpHandler(deps: Deps) {
  return async (event: PreSignUpTriggerEvent): Promise<PreSignUpTriggerEvent> => {
    if (deps.policy.mode === "open") return event;
    // Users created by an AWS administrator (console/CLI) are trusted.
    if (event.triggerSource === "PreSignUp_AdminCreateUser") return event;

    const email = (event.request.userAttributes.email ?? "").trim();
    const normalized = email.toLowerCase();
    const domain = normalized.split("@")[1] ?? "";

    if (deps.policy.adminEmails.includes(normalized)) return event;
    if (deps.policy.allowedEmailDomains.includes(domain)) return event;

    const now = (deps.now ?? (() => new Date()))();
    const candidates = normalized === email ? [email] : [email, normalized];
    for (const candidate of candidates) {
      const pending = await deps.invitations.findPendingByEmail(candidate);
      if (pending.some((invitation) => !isInvitationExpired(invitation, now))) return event;
    }

    throw new Error("Sign-up on this Zerverless installation is by invitation only.");
  };
}

const env = loadPreSignUpEnv();
const table = new Table(createDocumentClient(), env.TABLE_NAME, env.GSI1_NAME);

export const handler = createPreSignUpHandler({
  invitations: new InvitationRepository(table),
  policy: env.policy,
});
