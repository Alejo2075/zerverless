---
name: aws-cicd-ts-deploy
description: >-
  Principles for safely deploying AWS CDK TypeScript infrastructure from
  automation, in any project, on any CI platform: no static AWS credentials,
  least-privilege deploy roles, environment isolation, mandatory diff before
  deploy, and a real human approval gate. Use whenever a task involves
  connecting a CI/CD pipeline to AWS, setting up a deploy role, deciding how
  a pipeline should reach a real AWS account, or actually triggering a
  deploy — even when none of that is said explicitly: "set up deploys",
  "connect this to AWS", "wire this pipeline to prod", "why did the deploy
  fail", "deploy this to staging". This skill owns deployment safety and the
  deploy operation only. It never writes CDK stack code (aws-cdk-ts-infra)
  or Lambda handler code (aws-lambda-ts-handlers), and it does not assume
  any specific CI platform or monorepo tool — adapt the shape to whatever
  the project actually uses.
---

# AWS Deploy Principles

How infrastructure gets from reviewed code into a real AWS account, safely and repeatably — independent of which CI platform, monorepo tool, or task runner a given project happens to use. The principles below are the constant; GitHub Actions, GitLab CI, CircleCI, Turborepo, Nx, plain npm scripts — all of that is just which shape a given project poured these principles into.

## Responsibility boundary

This skill owns deployment safety: credentials, roles, environment gating, and the deploy operation itself. It does not own the CDK stack code being deployed (`aws-cdk-ts-infra`) or the Lambda handler code inside it (`aws-lambda-ts-handlers`). If a deploy fails because the stack itself is wrong, that's not this skill's job to fix — flag it and hand off.

## Non-negotiables

- **No static AWS access keys, ever.** Authenticate the pipeline with short-lived, federated credentials (OIDC, or whatever equivalent the CI platform offers) — never a long-lived `AWS_ACCESS_KEY_ID`/`AWS_SECRET_ACCESS_KEY` pair sitting in a secret store.
- **The deploy identity gets only what it needs to deploy** — in a CDK project, that's `sts:AssumeRole` on the roles CDK's own bootstrap already created (deploy, lookup, file-publishing, image-publishing), nothing broader. Never attach an admin policy to a CI identity because it's easier.
- **One trusted identity per environment, not one for everything.** A dev-scoped credential must not be able to touch the prod account. If dev and prod are different AWS accounts, this is automatic; if they share an account, enforce it with distinct roles and distinct trust conditions.
- **Prod only deploys from the protected branch/ref**, checked explicitly in the pipeline — never trust that whoever triggered a manual run picked the right branch by convention.
- **Never deploy without showing a diff first.** The person approving needs to see what's about to change before it changes, every time, prod especially.
- **A real human has to approve prod, every single time.** Prefer the CI platform's native protected-environment/required-approver mechanism when it's available. When it isn't — a paid-tier feature that's genuinely not available on the current plan is a real, common case — don't fall back to an unprotected auto-deploy. Fall back to a trigger that only runs on deliberate human action (a manual/on-demand run, not "runs automatically whenever code lands on the main branch"), and treat that trigger itself as the approval gate.
- **Never trigger an actual deploy that wasn't clearly requested in the current conversation.** Discussing a change, reviewing a diff, or planning a rollout is not a request to ship it.
- **Verify empirically, don't assume — for both credentials and plumbing.** OIDC trust conditions depend on the exact claim format the identity provider sends, and that format is not always what the documentation examples show (providers add fields like immutable numeric IDs over time). Before writing a trust policy from memory, add a temporary step that prints the actual claims received, confirm them once, then remove the debug step and write the policy against real values.
- **Verify that wrapper tooling actually passes credentials and account/region variables through.** Monorepo task runners, Makefiles, and other command wrappers often strip environment variables from the child process by default unless told not to. If a deploy command runs through such a wrapper instead of being invoked directly, confirm — by testing against real credentials and checking which account the operation actually touched — that the wrapper isn't silently dropping the variables that determine which AWS account gets targeted. A dropped account variable can mean a "dev" deploy silently lands in prod with no error at all.

## AWS-side setup (the part that's actually universal)

One-time per AWS account, before any deploy role matters: bootstrap the account for CDK, using an admin credential, never the CI role.

```bash
cdk bootstrap aws://<account>/<region>
```

This creates the roles a deploy identity should be scoped to — assume only these, never grant equivalent permissions directly:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": "sts:AssumeRole",
      "Resource": [
        "arn:aws:iam::<account>:role/cdk-hnb659fds-deploy-role-<account>-<region>",
        "arn:aws:iam::<account>:role/cdk-hnb659fds-lookup-role-<account>-<region>",
        "arn:aws:iam::<account>:role/cdk-hnb659fds-file-publishing-role-<account>-<region>",
        "arn:aws:iam::<account>:role/cdk-hnb659fds-image-publishing-role-<account>-<region>"
      ]
    }
  ]
}
```

The trust policy on that role is where the federation actually happens — the principal is whichever identity provider the CI platform federates through (GitHub Actions, GitLab, etc. each have their own OIDC issuer URL), and the condition should pin down both the calling repo/project **and** the environment it's deploying to:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Principal": { "Federated": "arn:aws:iam::<account>:oidc-provider/<your CI platform's OIDC issuer>" },
      "Action": "sts:AssumeRoleWithWebIdentity",
      "Condition": {
        "StringEquals": {
          "<issuer>:aud": "<expected audience>",
          "<issuer>:sub": "<verified subject claim for this exact repo + environment — confirm the real format first>"
        }
      }
    }
  ]
}
```

Don't fill in the `sub` condition from a remembered format. Confirm it for the specific CI platform in use, for this exact project, before it goes into the policy.

## Shape of the pipeline (adapt to whatever platform is actually in use)

Regardless of CI platform, the deployment path has three distinct stages, and they should be distinct pipeline steps or jobs, not blurred together:

1. **Validate** — lint, typecheck, test, build. No AWS access needed or granted.
2. **Diff** — read-only, runs automatically whenever infrastructure code changes (e.g. on a pull request), using the deploy identity's read/lookup permissions to show what would change. Never deploys anything.
3. **Deploy** — the only stage with write access to AWS, gated by the approval mechanism above (native reviewer protection, or human-triggered-only as the fallback), and scoped to exactly one environment per run.

## Running and monitoring a deploy

Whatever the platform's mechanism for a manual/on-demand run is, use it deliberately and then follow it to completion — check status, and on failure pull the actual failure logs and understand the cause before retrying. Re-running a failed prod deploy without knowing why it failed defeats the entire point of having a manual gate in the first place.

## Checklist

- [ ] No static AWS keys anywhere in the pipeline
- [ ] Deploy identity's trust condition verified against real, observed claims — not assumed from memory or documentation examples
- [ ] Trust condition scoped per environment; one environment's identity cannot assume another's role
- [ ] Deploy role can only assume the CDK-bootstrap-created roles, nothing broader
- [ ] Prod deploy step explicitly checks it's running from the protected branch/ref
- [ ] A diff is generated and visible before any deploy, every time
- [ ] Prod has a real approval gate — native required-reviewer protection, or human-triggered-only as the deliberate fallback — never an unprotected auto-deploy
- [ ] Any task-runner/wrapper layer between the pipeline and the actual deploy command has been verified (against real credentials) to pass through the variables that determine target account/region
- [ ] A deploy was triggered only because it was clearly requested this turn, and its result was followed to completion, not fired and forgotten
