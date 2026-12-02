# Zerverless Roadmap

## Purpose

This roadmap defines the main phases required to take Zerverless from product definition to launch.

It is intentionally simple and focused on what must be built and what proves each phase is complete.

## Roadmap

| Status | Phase | Build | Done means |
|---|---|---|---|
| ✅ | **Define** | Product scope, target users, positioning, MVP boundaries | MVP is clear |
| ✅ | **Foundation** | Repository, monorepo, shared tooling, AWS CDK, CI, environments | Platform deploys |
| ✅ | **Onboard** | Authentication, registration, workspace creation (the marketing site moved to the consultancy's repo — ADR 036) | Users can register |
| ✅ | **Connect** | Cross-account IAM roles, AWS STS, account validation, read and deploy permissions | AWS is connected |
| ✅ | **Discover** | Resource inventory, workload mapping, resource graph, environment association | Architecture is visible |
| 🟡 | **Create** | AI-assisted requirements, architecture generation, application code, tests, AWS CDK | App is generated |
| 🟡 | **Deploy** | Change Plan review states, approval, CodeBuild runner, deployment execution, verification | Changes deploy safely |
| 🟡 | **Operate** | Logs, metrics, errors, deployment context, issue investigation | Issues are explained |
| 🟡 | **Optimize** | Findings, evidence, recommendations, generated corrections, reviewable changes | Improvements are ready |
| 🟡 | **Self-host** | Installation config, invite-only sign-up, runtime console config, optional email, AI usage budgets, self-hosting guide | Anyone can install it |
| 🟡 | **Release** | Public open-source release, contribution process, versioning, release notes, support readiness | Users complete the flow |

> Status legend: ✅ done and verified end to end on AWS · 🟡 implemented and covered by automated tests (unit, contract, infrastructure assertions, `cdk synth`), pending end-to-end verification on a real AWS account · `[ ]` not started.
> When a 🟡 phase has been verified on AWS against its "Done" criteria, replace it with ✅.

---

## Phase 1 — Define

### Build

- Product scope
- Target users
- Core value proposition
- MVP capabilities
- Explicit exclusions
- Pricing model
- Product principles
- Success metrics
- Brand direction
- Design system
- Development roadmap

### Done

The MVP is clear.

This phase is complete when:

- The product is defined in `docs/product.md`.
- The MVP scope and exclusions are approved.
- The target users are clear.
- The pricing direction is defined.
- Brand assets and the design system are documented.
- No unresolved product decision blocks implementation.

---

## Phase 2 — Foundation

### Build

- Monorepo
- Shared TypeScript configuration
- Package management
- Linting and formatting
- Testing foundation
- AWS CDK infrastructure
- Development and production environments
- CI validation
- AI framework setup

### Done

The platform deploys.

This phase is complete when:

- The monorepo is functional.
- Linting, type checking, and tests run successfully.
- Development and production environments are separated.
- The platform can deploy its own foundational AWS infrastructure.
- CI validates every change; deployment runs directly against AWS (`pnpm infra:deploy:dev` / `pnpm infra:deploy:prod`), never automatically, per ADR 005 and the `aws-cicd-ts-deploy` skill.
- The AI framework used to develop the project (custom skills, conventions) is in place.

Shared configuration, logging/observability, and core domain contract packages are not part of Foundation — each is built inside the phase that first needs it, not scaffolded ahead of time.

---

## Phase 3 — Onboard

### Build

- Marketing site
- Authentication
- Email and password sign-in (ADR 011 — the only sign-in method for MVP)
- User registration
- Workspace creation
- Basic workspace roles
- Project creation
- Initial onboarding experience

### Done

Users can register.

This phase is complete when:

- A visitor can understand what Zerverless does.
- A user can create an account and sign in.
- A user can create a personal or shared workspace.
- A user can create a project.
- The onboarding flow guides the user toward connecting AWS or creating an application.

---

## Phase 4 — Connect

Scoped to AWS account connections only. GitHub repository connection is deferred — it is not part of this phase's Build or Done list. ADR 016 (GitHub App over OAuth App) stays as the accepted decision for whenever that work is scheduled; nothing about it is reopened by this deferral.

### Build

- Cross-account IAM role setup
- AWS STS integration
- Temporary credentials
- Read-only role
- Deployment role
- Connection validation
- Permission validation
- Multiple AWS accounts per workspace
- Account assignment by project and environment
- Connection troubleshooting

### Done

AWS is connected.

This phase is complete when:

- A user can connect an AWS account without permanent access keys.
- Zerverless can assume the configured IAM role.
- Read and deployment permissions remain separate.
- The connection can be validated.
- Multiple AWS accounts can be assigned to different projects or environments.
- Connection failures include clear recovery guidance.

---

## Phase 5 — Discover

### Build

- Supported-resource inventory
- Workload discovery
- Resource relationships
- Resource graph
- Project and environment association
- Architecture visualization
- Existing CDK project import
- Desired-state and deployed-state comparison
- Drift detection
- Discovery history

### Done

Architecture is visible.

This phase is complete when:

- Zerverless can discover supported AWS serverless resources.
- Resources can be grouped into an application.
- Users can see the main relationships between resources.
- Every resource shows its account, region, project, and environment.
- Git and AWS state can be compared.
- Meaningful drift can be identified and explained.

---

## Phase 6 — Create

Deploy in this phase is a narrow CodeBuild trigger for the newly generated project only, not Phase 7's full Change Plan review/approval lifecycle (ADR 022). GitHub repository creation or update is deferred — download only; ADR 016 stays accepted for whenever GitHub work is scheduled, and Phase 4's same deferral note applies unchanged. Cost/usage shown to the user is AI-estimated informational text, not an enforced authorization gate — there is no billing in the self-hosted engine (ADR 036). Code (CDK stack and Lambda handlers alike) is written by AI per file, not by deterministic templates (ADR 025). Generation-time validation runs real `npm install`/`tsc --noEmit`/`cdk synth` via a dedicated CodeBuild run before a project is marked ready, not just structural checks (ADR 026, supersedes ADR 023).

### Build

- Requirement capture
- AI-assisted architecture generation
- Supported serverless patterns
- AWS CDK generation
- TypeScript Lambda generation
- Tests
- Observability defaults
- Documentation
- Project preview
- Project download
- ~~GitHub repository creation or update~~ (deferred — see note above)
- Generation validation
- Usage estimation

### Done

The app is generated.

This phase is complete when:

- A user can describe an application and receive a complete project.
- Generated CDK genuinely installs, typechecks, and synthesizes — verified for real at generation time, not just at deploy (ADR 026).
- Generated application code passes type checking and tests.
- Unsupported requirements are rejected or adapted with an explanation.
- Projects can be downloaded.
- Generation cost is estimated before execution.

---

## Phase 7 — Deploy

### Build

- Change Plan review states (Draft, Validating, Ready for Review, Approved, Deploying, Verifying, Completed)
- Approval permissions by project and environment
- AWS CodeBuild deployment runner
- `cdk synth`, `cdk diff`, `cdk deploy` execution
- Deployment logs and output capture
- Deployment verification
- Native CloudFormation rollback
- Manual redeployment of the previous successful version
- Deployment history

### Done

Changes deploy safely.

This phase is complete when:

- A user can review a Change Plan before it deploys.
- Approval requires explicit user action, and the required permission still holds at execution time.
- Deployments execute in an isolated runner using temporary credentials.
- Deployment logs and results are captured and visible to the user.
- A deployment can be verified after execution.
- Failed deployments include recovery guidance.
- No deployment happens without explicit approval.

---

## Phase 8 — Operate

### Build

- Logs analysis
- Metrics analysis
- Error investigation
- Deployment correlation
- Queue analysis
- Event analysis
- Step Functions analysis
- Resource configuration context
- Evidence-backed findings
- Probable causes
- Recommended next steps
- Optional continuous monitoring
- Finding history

### Done

Issues are explained.

This phase is complete when:

- A user can investigate a supported operational problem.
- Findings include logs, metrics, configuration, or deployment evidence.
- Zerverless distinguishes facts, hypotheses, and uncertainty.
- Recent deployments can be correlated with incidents.
- Users receive practical next steps.
- Continuous monitoring can detect meaningful findings without modifying workloads.

---

## Phase 9 — Optimize

### Build

- Cost checks
- Security checks
- Reliability checks
- Performance checks
- Observability checks
- Evidence collection
- Impact estimation
- Finding prioritization
- Recommended corrections
- Generated application changes
- Generated AWS CDK changes
- Validation results
- Reviewable Change Plans

### Done

Improvements are ready.

This phase is complete when:

- Zerverless can run a reliable initial set of optimization checks.
- Every finding includes evidence, impact, and a recommendation.
- Recommendations are limited to supported services and patterns.
- Proposed corrections are generated and validated.
- Users can review changes before anything is deployed.
- No optimization is applied automatically.

---

## Phase 10 — Self-host

Replaces the original Monetize phase: Zerverless is open source and self-hosted, with no billing (ADR 036).

### Build

- `zerverless.config.json` per installation — no account ids, domains, or emails in the repository
- Optional custom domain; globally unique Cognito prefix domain otherwise
- Invite-only sign-up (PreSignUp trigger): admins, allowed domains, pending invitations
- Optional SES sender for invitation emails
- Runtime `config.json` for `apps/platform`, written at deploy time — one build for any installation
- AI usage budgets and estimates instead of credits for sale
- Self-hosting guide (`docs/self-hosting.md`)

### Done

Anyone can install it.

This phase is complete when:

- A fresh clone deploys to a new AWS account with only `zerverless.config.json` and `pnpm infra:deploy`.
- The first admin can sign up; strangers cannot.
- The console works on CloudFront's default domain and on a custom domain without a second deploy.
- Invitations work with and without an email sender.
- No installation-specific value remains in the repository.

---

## Phase 11 — Release

### Build

- Public repository under Apache-2.0
- Contribution guide, code of conduct, security policy
- Issue and pull-request templates
- Semantic versioning and release notes
- End-to-end test on a fresh AWS account
- Security review
- Documentation pass
- Support channel (and the consultancy's paid support offer)

### Done

Users complete the flow.

This phase is complete when users can reliably, on their own installation:

1. Deploy Zerverless.
2. Sign up as the first admin and invite teammates.
3. Create a workspace and project.
4. Generate a new application or connect an existing one.
5. Connect an AWS account.
6. Discover and visualize a workload.
7. Investigate an issue or run optimization checks.
8. Review proposed changes.
9. Approve and deploy safely.
10. Verify the result and see estimated AI usage.

---

## MVP Boundary

The MVP is complete when Zerverless supports one reliable end-to-end path through the full product experience, matching the Core Product Loop in `docs/product.md`:

```text
Register
→ Create or Connect an Application
→ Connect AWS
→ Discover
→ Operate or Optimize
→ Generate Change Plan
→ Review
→ Approve
→ Deploy
→ Verify
```

"Create or Connect an Application" and "Connect AWS" are different actions: creating or connecting an application does not require an AWS account, but discovering, operating, optimizing, or deploying a real workload does. A user creating a brand-new application can defer AWS connection until they are ready to deploy.

The MVP does not require maximum depth in every capability. It requires a complete, understandable, and safe workflow.

## Development Order

```text
Define
→ Foundation
→ Onboard
→ Connect
→ Discover
→ Create
→ Deploy
→ Operate
→ Optimize
→ Self-host
→ Release
```

This is the order capabilities are built, not the order a user experiences them — see MVP Boundary above for the user-facing path. Some phases may overlap, but a phase should not begin until its required foundations are stable.
