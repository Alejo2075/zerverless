# ADR 015: The Customer Deployment Role Delegates to the Customer's Own CDK Bootstrap Roles

## Status

Accepted

## Context

ADR 004 requires a deployment role, separate from the read role, assumed only during an approved deployment workflow. ADR 006 puts the actual deployment in AWS CodeBuild, running `cdk synth`, `cdk diff`, and `cdk deploy` against the customer's account. ADR 014 settles how the role is created and what may assume it — but not what the role is allowed to do once assumed.

That question has no comfortable answer if the role carries deployment permissions directly. Zerverless generates arbitrary supported serverless applications, so "enough to deploy anything the generator can produce" means Lambda, API Gateway, DynamoDB, SQS, SNS, S3, EventBridge, Step Functions, CloudWatch, Cognito, plus IAM role and policy creation for every generated function, plus CloudFormation itself. Written as an explicit policy that is either:

- effectively `AdministratorAccess` with extra words — unacceptable to ask of a customer for a product whose entire pitch includes safety; or
- an enumerated policy that breaks with an `AccessDenied` mid-deploy every time a later phase adds a supported resource type, in the customer's account, during their deployment.

Meanwhile, every account that can run `cdk deploy` at all has already solved this problem: `cdk bootstrap` creates `cdk-<qualifier>-deploy-role-*`, `-file-publishing-role-*`, `-image-publishing-role-*`, and `-lookup-role-*`, and the customer has already made a considered decision about what CDK may do there — including any narrowing via `--cloudformation-execution-policies`.

## Decision

The customer deployment role carries **no deployment permissions of its own**. It carries:

- `sts:AssumeRole` on the customer's own CDK bootstrap roles (`arn:aws:iam::<account>:role/cdk-<qualifier>-*-<account>-<region>`), and
- read-only CloudFormation (`cloudformation:Describe*`, `List*`, `GetTemplate`) so deployment status and drift can be reported without assuming anything.

`cdk deploy` then proceeds exactly as it does from a developer's laptop: it assumes the bootstrap roles itself. Zerverless's deployment path inherits whatever permission boundary the customer already set on their bootstrap stack.

The bootstrap qualifier is a template parameter, defaulting to CDK's own default (`hnb659fds`), because customers with a custom qualifier are the exact customers who will have deliberately narrowed their bootstrap policies.

**Connection validation checks for bootstrap.** It reads the `/cdk-bootstrap/<qualifier>/version` SSM parameter in the target account and region. If it is missing, the connection is reported as `degraded` with the exact `cdk bootstrap aws://<account>/<region>` command to run — surfaced during connection, not discovered as an opaque failure during a real deployment in Phase 7.

## Consequences

### Positive

- Zerverless never asks a customer for administrator-equivalent permissions, and never has to justify a policy it cannot honestly bound.
- The customer's existing decision about what CDK may do in their account is respected rather than duplicated or overridden.
- Adding a newly supported AWS resource type in a later phase requires no customer-facing IAM change at all.
- The permission boundary is one the customer can inspect and narrow with tooling they already understand.

### Negative

- **Deployment requires a bootstrapped account.** Read-only connection does not, so discovery, operational analysis, and optimization all work without it — but a customer who wants deployment must run `cdk bootstrap`. This must be stated plainly in the UI at connection time.
- Zerverless's effective deployment permissions are whatever the customer's bootstrap grants, which is usually broad (`AdministratorAccess` is the bootstrap default). The improvement is honesty about where that boundary lives and who owns it, not a reduction in the ceiling for a default bootstrap.
- A customer with a non-default qualifier must supply it, and a wrong value surfaces as a failed validation rather than a working connection.
- Role chaining applies: a session obtained by assuming the Zerverless deployment role and then a bootstrap role is capped at one hour. Deployments longer than an hour need credential refresh in the runner, which is Phase 7's problem to solve and is noted here so it is not a surprise.

## Follow-up

- Phase 7 (Deploy) must handle bootstrap-role session refresh for deployments exceeding the one-hour chained-session limit.
- Offer guidance (not enforcement) on narrowing `--cloudformation-execution-policies` for customers who want a tighter deployment boundary than the bootstrap default.
