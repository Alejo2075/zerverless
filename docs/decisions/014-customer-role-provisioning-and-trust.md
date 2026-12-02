# ADR 014: Customer IAM Role Provisioning via a Published CloudFormation Template, with Prefix-Scoped Trust

## Status

Accepted

## Context

ADR 004 established that customer AWS accounts connect through cross-account IAM roles assumed with STS, using a role ARN, an external ID, a scoped trust policy, and short-lived credentials — and explicitly deferred the concrete policies, role templates, and onboarding flow: "The exact IAM policies, role templates, and onboarding flow must be versioned and documented separately." Phase 4 (Connect) is where that becomes blocking.

Three questions have to be answered together, because the answers constrain each other:

1. **How does the customer create the roles?** Hand-written console instructions have a high drop-off rate and reliably produce subtly wrong trust policies — a missing `sts:ExternalId` condition is invisible to the customer and silently removes the confused-deputy protection the whole design depends on. A customer-run CDK construct assumes the customer already uses CDK, which is exactly what many accounts being connected for discovery will not.

2. **What principal does the customer's trust policy trust?** Naming individual Lambda execution role ARNs is not viable: CDK-generated role names are not stable across stack refactors, so every redeploy could invalidate every customer's trust policy at once, with no way for Zerverless to fix it from its own side. IAM does not allow wildcards inside a `Principal` ARN, so the naive "trust `role/zerverless-*`" form is not expressible there.

3. **How is ADR 004's "read and deployment permissions must remain separate" actually enforced?** Two separate roles with two separate policies is necessary but not sufficient: if every Zerverless Lambda can assume both, the separation exists only in the customer's account and depends entirely on Zerverless's own code being correct about which role it picks.

The read role's permission scope is part of the same decision, because it determines what the template contains.

## Decision

### Provisioning: a Zerverless-published CloudFormation template

Zerverless publishes a versioned CloudFormation template that creates both roles. The connection flow generates a pre-filled CloudFormation **quick-create console URL** — with the external ID and the Zerverless platform account ID already filled in as stack parameters — that the customer opens in their own account. The template's stack outputs give the two role ARNs, which the customer pastes back into Zerverless.

The template is authored as CDK in `infrastructure/customer-templates/` and synthesized at build time to a versioned static file (`aws-connect-v1.json`), published under the marketing site's existing CloudFront distribution. It is a reviewable artifact in git, not a string assembled inside a Lambda.

A copy-pasteable manual path (the same template body, downloadable) remains available for customers whose policy forbids launching a third-party quick-create URL.

**Zerverless generates the external ID** — 32 random bytes, base64url — per connection. It is never chosen or supplied by the customer, which is the standard confused-deputy protection: a customer-chosen or guessable value lets a third party who learns a role ARN ask Zerverless to assume it on their behalf.

### Trust: account root, narrowed by two conditions

Each role's trust policy names the Zerverless platform account root as principal and narrows it with two conditions:

```jsonc
{
  "Principal": { "AWS": "arn:aws:iam::<zerverless-platform-account>:root" },
  "Action": "sts:AssumeRole",
  "Condition": {
    "StringEquals": { "sts:ExternalId": "<per-connection external id>" },
    "ArnLike": { "aws:PrincipalArn": "arn:aws:iam::<zerverless-platform-account>:role/zerverless-connect-<stage>-*" }
  }
}
```

`aws:PrincipalArn` with `ArnLike` is what expresses the wildcard that `Principal` cannot. It survives CDK refactors (the prefix is a naming convention Zerverless controls, not a generated name), while still preventing every other role in the Zerverless account from assuming the customer's role.

The deployment role's trust policy is identical except the prefix is `zerverless-deploy-<stage>-*`.

### Separation: enforced by the role-name prefix

**That prefix split is the enforcement mechanism for ADR 004's read/deploy separation.** A Lambda in the read path is provisioned with a role named `zerverless-connect-<stage>-*`; the customer's deployment role will not accept it, regardless of what Zerverless's own IAM policies say or what a bug in Zerverless's code attempts. The separation holds in the customer's account, not merely in Zerverless's intent.

To make that true, every Lambda that touches customer accounts is given an **explicit `roleName`** with the correct prefix, through a shared CDK helper rather than per-stack discipline. Additionally, Zerverless's own `sts:AssumeRole` policies are resource-scoped to `arn:aws:iam::*:role/ZerverlessReadRole-*` (read path) and `.../ZerverlessDeploymentRole-*` (deploy path), so a handler cannot be induced to assume an arbitrary ARN a user pastes into a request body.

### Read role permissions: curated and versioned, not `ReadOnlyAccess`

The read role gets a curated inline policy, not the AWS-managed `ReadOnlyAccess`. `ReadOnlyAccess` grants `s3:GetObject`, `dynamodb:GetItem`, `sqs:ReceiveMessage` and similar — it reads customer *data*, not just configuration. Asking for it would contradict the least-privilege posture the rest of the product is built on, for permissions the product never uses.

Scope: `List*`/`Describe*`/`Get*Configuration` for the supported services in `docs/product.md` → Supported Technologies, plus `cloudformation:Describe*`/`List*`/`GetTemplate`, `logs:Describe*`/`FilterLogEvents`, `cloudwatch:ListMetrics`/`GetMetricData`/`GetMetricStatistics`, `tag:GetResources`, and `sts:GetCallerIdentity`.

Cost Explorer (`ce:GetCostAndUsage`) is a **separate template parameter, defaulted off** — it is the one permission in the set with a per-call charge, so it is opt-in rather than silently enabled.

The policy carries a version number, echoed in a stack output and stored on the connection record, so an outdated connection can be detected and upgraded rather than surfacing as a bare `AccessDenied` in a later phase.

## Consequences

### Positive

- The customer never hand-writes a trust policy, so the external-ID condition cannot be accidentally omitted.
- Trust policies survive Zerverless-side refactors — no customer action is needed when Lambda roles are recreated.
- Read/deploy separation is enforced in the customer's account, and is testable: a negative test asserts no read-path role can assume a `ZerverlessDeploymentRole-*`.
- The read policy is honest about what it grants: it reads configuration, metrics, and logs, and cannot read object or item data.
- Policy versioning gives a supported upgrade path as later phases need new permissions.

### Negative

- Zerverless must maintain, publish, and version a customer-facing template indefinitely; a mistake in it is deployed into customer accounts.
- Every new supported AWS service in a later phase means a new template version and a customer-facing upgrade prompt, not just a Zerverless-side change.
- The role-name prefix convention is load-bearing security: a Lambda provisioned without an explicit `roleName`, or with the wrong prefix, silently loses access rather than failing loudly at deploy time. The shared helper plus the infrastructure assertion exist specifically to catch that.
- Publishing the template on the marketing site's distribution couples a security artifact to that app's deploy; the template file is versioned and immutable, so a redeploy cannot silently change what an existing customer launched.

## Follow-up

- An automated template-upgrade path (currently the customer re-launches the stack manually) once there is a second version in the wild.
- AWS Organizations / delegated-admin bulk onboarding for customers with many accounts.

## Amendment (Phase 4 build — connection validation)

Building `services/connections`' validation engine surfaced a case this ADR's original two-prefix model didn't account for: **connection validation has to test both roles**, including the negative check that a read session cannot reach the deployment role. One Lambda does this, and its own execution role therefore needs `sts:AssumeRole` on both `ZerverlessReadRole-*` and `ZerverlessDeploymentRole-*` — which no single `zerverless-connect-<stage>-*` or `zerverless-deploy-<stage>-*` role name can satisfy on its own.

Rather than weaken the two-prefix separation for every Lambda, a third principal prefix is added, trusted by *both* customer roles: `zerverless-validate-<stage>-*`. It is granted to exactly one Lambda in the entire product — the connection validator — whose sole job is to verify both roles work and that they stay separated from each other. No other Lambda, in this phase or any planned later one, is given this prefix; discovery, deployment, and every other operational Lambda still gets exactly one of the original two prefixes and remains structurally unable to cross the boundary.

This is implemented as an `ArnLike` condition with two values (`aws:PrincipalArn` accepts a list, evaluated as OR) rather than a second trust statement, and does not change the read role's own permissions or the deployment role's bootstrap-delegation model — only who may assume them. `infrastructure/customer-templates/aws-connect-stack.ts` and its tests are the source of truth for the exact condition; this note exists so the exception is visible here rather than only in code.

## Amendment 2 (found during hands-on dev testing — template hosting)

The original Decision published the template "under the marketing site's existing CloudFront distribution." Launching the resulting quick-create URL in a real browser failed with **"TemplateURL must be a supported URL"** — CloudFormation's console-based quick-create flow only accepts a `templateURL` matching a direct S3 URL pattern (`https://<bucket>.s3.<region>.amazonaws.com/<key>` or `https://s3.<region>.amazonaws.com/<bucket>/<key>`). A CloudFront-fronted URL, even one that ultimately serves the same S3 object, is rejected outright — this is undocumented in AWS's own quick-create guide and only surfaced by actually clicking the launch button.

**Correction:** the template is published to its own dedicated, public S3 bucket (`ConnectionsServiceStack`'s `CustomerTemplatesBucket`), unrelated to `apps/site`'s private, CloudFront-only static hosting. The bucket allows unauthenticated `s3:GetObject` — the only public-read exception anywhere in this codebase's infrastructure, and deliberately scoped to a bucket holding nothing but this one published, versioned, non-sensitive artifact. `TEMPLATE_BASE_URL` is now `https://<bucket>.s3.<region>.amazonaws.com`, computed inside `ConnectionsServiceStack` itself rather than passed in from `SiteStack` — which also removes a deploy-order dependency the original design didn't need. The committed file at `apps/site/public/templates/aws-connect-v1.json` remains the single source of truth; both the (now unused for this purpose) CloudFront copy and the new S3 bucket are populated from the same build step, so there is still exactly one artifact to review per template version.
