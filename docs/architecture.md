# Zerverless Architecture

## Purpose

This document defines how the Zerverless system is structured and how its main applications, services, packages, integrations, and infrastructure interact.

Product behavior belongs in `docs/product.md`.  
Development order belongs in `docs/roadmap.md`.  
Interface rules belong in `docs/design-system.md`.  
Development practices belong in `docs/development.md`.  
Accepted long-term decisions belong in `docs/decisions/`.

## Architecture Goals

Zerverless should be:

- AWS-native
- Serverless-first
- Secure by default
- Multi-tenant
- Event-driven where asynchronous work is required
- Modular
- Observable
- Testable
- Extensible to additional AWS services and Lambda runtimes
- Safe for customer infrastructure operations

## Architecture Principles

### Clear Boundaries

Business logic must remain separate from:

- UI frameworks
- AWS Lambda handlers
- Persistence implementations
- External integrations
- Infrastructure definitions

### Shared Contracts

The web platform, CLI, backend services, and workers should use the same typed contracts and domain models.

### Asynchronous by Default for Long Operations

Long-running actions such as discovery, generation, analysis, optimization, and deployment should not execute inside synchronous API requests.

### Least Privilege

Customer AWS access must use temporary credentials and narrowly scoped permissions. Zerverless must never store permanent AWS access keys for customer accounts.

### Explicit Approval

Infrastructure and production changes require explicit user approval before execution.

### Observable Execution

Every long-running action should expose:

- Status
- Progress
- Logs
- Errors
- Usage
- Result
- Correlation identifiers

---

## System Overview

Zerverless is composed of:

Zerverless is open source and self-hosted (ADR 036): every installation runs the whole system below in one AWS account and region it owns. There is no shared, multi-tenant deployment.

```text
Web Platform
CLI (planned)
Public API
Six Backend Services (see Backend Platform)
Shared Packages
AWS Infrastructure
External Integrations
```

Each backend service owns its own application-service layer, workers, and workflows — see Backend Platform for the full list and Service Interaction and Data Ownership for how they coordinate.

High-level interaction:

```text
User
  ├── Web Platform
  └── CLI (planned)
        ↓
     Public API
        ↓
 The Owning Backend Service
        ↓
 Events, Queues, and Workflows
        ↓
 That Service's Workers, or the CodeBuild Deployment Runner
        ↓
 Connected AWS Accounts and the Installation's Data Stores
```

---

## Applications

### Marketing Site

Not part of this repository. The public website belongs to the Zerverless consultancy and lives in its own repository (ADR 036).

### Web Platform

Location: `apps/platform`

Primary responsibilities:

- User onboarding
- Workspace management
- Project management
- AWS account connections
- Repository connections
- Discovery results
- Architecture visualization
- Generation flows
- Operational findings
- Optimization findings
- Review and approval
- Deployment status
- AI usage estimates and monitoring budgets

Initial stack:

- React
- Vite
- Cloudscape Design System
- TanStack Router
- TanStack Query
- React Flow
- Monaco Editor

The web platform communicates with the backend only through typed API contracts.

The build carries no endpoints. At startup it loads `/config.json` (API URL, User Pool and client ids, Hosted UI domain, region), which `PlatformAssetsStack` writes from other stacks' outputs at deploy time, so one build serves any installation (ADR 036). Local `pnpm dev` uses `VITE_*` variables instead.

### CLI

Location: `apps/cli`

Primary responsibilities:

- Authentication
- Workspace and project selection
- Account connection status
- Project inspection
- Local validation
- Generation and export commands
- Deployment interaction
- Operational queries

Initial stack:

- TypeScript
- oclif

The CLI must use the shared SDK and must not duplicate domain logic already implemented in backend or shared packages.

---

## Backend Platform

The backend is fully serverless and split into independently deployable services under `services/*`, one per bounded capability, instead of a single monolithic backend. Each service owns the Lambda handlers, workers, and workflows its capability needs, and depends on shared `packages/*` for domain logic, contracts, and AWS access.

Services (ADR 008, amended by ADR 036):

- `services/identity` — authentication, workspaces, projects, environments, authorization
- `services/connections` — AWS account connections
- `services/discovery` — AWS resource discovery, workload modeling
- `services/generation` — AI-assisted architecture and code generation
- `services/insights` — operational analysis and optimization checks (findings for both)
- `services/deployment` — change plan review, approval, deployment orchestration, and verification

The seventh service in the original design, `services/billing`, was dropped: the self-hosted engine has no billing (ADR 036).

See ADR 008 for the full rationale, including why operational analysis and optimization are one service rather than two.

A single API Gateway exposes one public API; each service owns the routes and Lambda handlers for its own domain. Service-to-service interaction follows the rules in [Service Interaction and Data Ownership](#service-interaction-and-data-ownership).

Primary AWS services:

- Amazon API Gateway
- AWS Lambda
- AWS Step Functions
- Amazon EventBridge
- Amazon SQS
- Amazon DynamoDB
- Amazon S3
- Amazon CloudWatch
- Amazon Cognito
- AWS CodeBuild
- AWS X-Ray

### Public API

Primary responsibilities:

- Authentication context
- Request validation
- Authorization
- Resource CRUD operations
- Starting long-running jobs
- Reading job status
- Returning product data
- Enforcing workspace and environment boundaries

The API should return quickly and delegate long-running work to asynchronous workflows.

### Application Services

Application services coordinate domain behavior such as:

- Workspace creation
- Project creation
- Environment management
- AWS connection validation
- GitHub repository linking
- Discovery requests
- Generation requests
- Findings
- Approval
- Deployment requests
- Usage recording

Each item is owned by its corresponding service (for example, workspace and project creation by `services/identity`, deployment requests by `services/deployment`). Application services depend on domain interfaces rather than infrastructure implementations.

### Background Workers

Background workers execute tasks such as:

- AWS resource discovery
- Repository analysis
- Workload modeling
- Application generation
- Operational analysis
- Optimization checks
- Validation
- Usage reconciliation
- Notifications

Each service defines only the workers its domain needs. Workers should consume typed messages and produce durable results.

### Workflow Orchestration

AWS Step Functions should coordinate operations that:

- Have multiple steps
- May run for several minutes
- Require retries
- Need checkpoints
- Need compensating actions
- Need visible execution state

Examples:

- Workload discovery
- Project generation
- Operational investigation
- Optimization execution
- Deployment preparation
- Deployment verification

### Event Distribution

Amazon EventBridge should distribute domain events that may be consumed by multiple independent components.

Examples:

```text
WorkspaceCreated
AwsAccountConnected
DiscoveryStarted
DiscoveryCompleted
FindingCreated
GenerationCompleted
DeploymentRequested
DeploymentCompleted
```

### Queues

Amazon SQS should isolate background processing and absorb bursts.

Queues should be used when:

- Work can be processed independently
- Backpressure is required
- Retry behavior must be controlled
- Processing should be decoupled from the API

Every queue should have:

- A dead-letter queue
- Retry rules
- Idempotent consumers
- Failure metrics
- Correlation identifiers

---

## Domain Model

The core domain should remain independent from AWS SDK and framework code.

### User

Represents an authenticated person.

Key relationships:

- Memberships
- Owned workspaces
- Approvals
- Usage activity

### Workspace

The top-level tenant boundary.

A workspace contains:

- Members
- Projects
- Connected AWS accounts
- Connected repositories

Initial roles:

- Owner
- Admin
- Member

### Membership

Represents one user's role within one workspace. The join between User and Workspace — a user can hold a different role in each workspace they belong to.

It includes:

- User
- Workspace
- Role
- Invited by
- Joined at

### Project

Represents one deployable AWS serverless application.

A project contains:

- One primary repository
- Additional connected repositories (optional, for multi-repo applications)
- Environments
- Workload model
- Findings
- Change Plans
- Generated artifacts
- Deployment history
- Usage records

### Environment

The MVP supports `dev` and `prod`.

Each environment has:

- One AWS account
- One AWS region
- Independent configuration
- Independent approval rules
- Independent read and deployment permissions

### AWS Account Connection

Represents a connection between Zerverless and a customer AWS account.

It stores metadata such as:

- AWS account ID
- Display name
- Region preferences
- Read role ARN
- Deployment role ARN
- External ID references
- Validation status
- Last successful connection

It must not store permanent AWS access keys.

### Repository Connection

Represents a linked GitHub repository.

It stores metadata such as:

- Installation
- Repository identifier
- Default branch
- Project association
- Last synchronization
- Granted capabilities

### Workload Model

Represents Zerverless's normalized view of a serverless application.

It may contain:

- Resources
- Relationships
- Entry points
- Event sources
- Data stores
- Queues
- Workflows
- Observability configuration
- Desired state
- Deployed state
- Drift

The workload model should not expose raw AWS SDK responses as the primary domain representation.

### Finding

Represents an operational or optimization result.

A finding includes:

- Type
- Category
- Severity
- Confidence
- Evidence
- Impact
- Explanation
- Recommendation
- Status
- Related resources

### Change Plan

Represents a reviewable set of proposed modifications.

It may contain:

- Application code changes
- AWS CDK changes
- Configuration changes
- IAM changes
- Affected resources
- Infrastructure diff
- Validation results
- Expected impact
- Estimated AWS cost impact
- Estimated product usage
- Deployment steps
- Verification steps
- Rollback information

### Deployment

Represents one deployment attempt.

It includes:

- Project
- Environment
- Approved Change Plan
- Requested by
- Approved by
- Status
- Runner
- Logs
- Started time
- Completed time
- Result
- Verification status
- Recovery information

### Usage Record

Dropped with `services/billing` (ADR 036). The only usage accounting is the per-run usage units of continuous monitoring (`MonitoringRun.creditsUsed`, ADR 032), capped by each monitoring configuration's AI usage budget.

---

## Service Interaction and Data Ownership

Splitting the backend into six services only works if every service knows when to read shared data directly, when to call another service, and when to just publish an event. This section is the contract for that.

### Data Storage

Zerverless uses one shared core DynamoDB table across all backend services (single-table design), not one table per service (ADR 007). A full database-per-service split would force a network call just to read data that's used everywhere — a Project, an Environment, a workspace membership — and for a tenant-scoped domain like this, that cost isn't worth the isolation it buys.

Each entity type has exactly one owning service for writes:

- `services/identity` owns User, Workspace, Project, Environment, Membership
- `services/connections` owns AWS Account Connection, Repository Connection
- `services/discovery` owns Workload Model
- `services/insights` owns Finding
- `services/deployment` owns Change Plan, Deployment

Ownership is enforced at the IAM layer: each service's Lambda execution role can only write items of its own entity type. Any service may read any entity directly from the shared table through a defined access pattern (partition key or GSI) — reads never require a network call to another service.

Tenant isolation is enforced twice: application code validates the workspace boundary on every request (see Data Isolation), and DynamoDB IAM policies restrict `dynamodb:LeadingKeys` to the caller's workspace wherever the access pattern allows it.

### Writes Across Service Boundaries

A service must never write directly to another service's entity type. When it needs one created, it calls that service's API instead — for example, `services/generation` and `services/insights` call `services/deployment`'s API to create a Change Plan rather than writing Change Plan items themselves.

Change Plan ownership splits by workflow stage:

- **Draft and Validating** — owned by whichever service produced the change (`services/generation` for new applications, `services/insights` for corrections). That service runs its own validation before the plan is handed off.
- **Ready for Review through Completed** — owned by `services/deployment` once it receives a validated draft.

### Synchronous vs. Asynchronous Coordination

Use a direct API call (synchronous) only when the caller cannot proceed without the answer. No such case exists today — the original one (a billing authorization check before every billable action) went away with `services/billing` (ADR 036).

Use an EventBridge event (asynchronous) for everything else: a service finishing work that other services may want to react to, but where nothing has to wait for that reaction (`DeploymentCompleted`, `FindingCreated`, and the rest of the events already defined under Event Distribution).

### UI Aggregation

No backend-for-frontend layer for the MVP. The Web Platform already uses TanStack Query and composes views from multiple direct, parallel calls to the shared Public API. Add a narrow, screen-specific aggregation endpoint only if a specific screen becomes measurably slow or chatty — not upfront.

### Cross-Service Tracing

AWS X-Ray is enabled end to end (API Gateway, Lambda, Step Functions, SQS, EventBridge). Every request carries a correlation identifier attached by `packages/observability` and propagated through every service it touches, so one user action can be traced across service boundaries instead of debugged one CloudWatch log group at a time.

---

## Authentication and Authorization

Amazon Cognito should provide the initial identity layer.

Supported sign-in methods:

- Email and password (ADR 011 — the only sign-in method for MVP; Google and GitHub were considered and dropped, see ADR 009/011)

Sign-in happens through Cognito's own Hosted UI, not a custom-built form — `apps/platform` redirects to it and receives an OAuth authorization code back, which it exchanges directly (see ADR 011).

Sign-up is gated by a Cognito PreSignUp trigger (ADR 036): in the default `invite-only` mode an email may register only if it is listed in `signUp.adminEmails`, belongs to `signUp.allowedEmailDomains`, or has a pending, unexpired workspace invitation. Users created by an AWS administrator are always allowed. PostConfirmation then creates the User record and grants pending invitations.

Multi-factor authentication must be available for email and password sign-in, and required for any user holding approval or deployment permissions.

Authorization must evaluate:

- User identity
- Workspace membership
- Workspace role
- Project access
- Environment access
- Approval permission
- Deployment permission

Authorization decisions should be implemented in shared domain policies rather than repeated inside individual API handlers.

---

## AWS Account Integration

Implemented by `services/connections`.

### Cross-Account Access

Customer accounts connect through IAM roles assumed by Zerverless using AWS STS.

The connection process should use:

- Role ARN
- External ID
- Trust policy
- Scoped permissions
- Temporary credentials

### Read Role

The read role supports:

- Resource discovery
- Configuration inspection
- Metrics access
- Logs access
- Deployment history inspection
- Cost and usage inspection when enabled

It must not allow infrastructure modification.

### Deployment Role

The deployment role supports approved deployment actions.

It should only be assumed during an authorized deployment workflow.

Read and deployment permissions must remain separate.

### Session Handling

Temporary credentials should:

- Use short session durations
- Be created only when required
- Never be returned to browser clients
- Never be written to application logs
- Be scoped to the current operation

### Connection Validation

Zerverless should validate:

- Role existence
- Trust relationship
- External ID
- Required permissions
- Account identity
- Region access

Validation results should explain missing or incorrect permissions.

---

## GitHub Integration

Implemented by `services/connections`.

GitHub integration should use a GitHub App for repository access.

Supported capabilities may include:

- Read repository metadata
- Read source code
- Read branches and commits
- Create repositories
- Create branches
- Create commits
- Open pull requests
- Update approved files

The MVP should not automatically merge pull requests.

Repository access uses its own GitHub App installation and permission scope — unrelated to user authentication, which no longer uses GitHub at all (ADR 011).

Webhook processing should:

- Verify signatures
- Be idempotent
- Store delivery identifiers
- Avoid duplicate processing
- Record failures

---

## Discovery Architecture

Implemented by `services/discovery`.

Discovery should follow this sequence:

```text
Request Discovery
→ Assume Read Role
→ Collect Supported Resources
→ Normalize Resources
→ Build Relationships
→ Associate Project and Environment
→ Compare Desired and Deployed State
→ Store Workload Model
→ Produce Findings
```

Initial supported services:

- AWS Lambda
- Amazon API Gateway
- Amazon DynamoDB
- Amazon SQS
- Amazon EventBridge
- Amazon CloudWatch
- AWS Step Functions
- Amazon SNS
- Amazon S3
- Amazon Cognito

Discovery collectors should be isolated by service so support can expand without changing the complete system.

Each collector should return normalized resources rather than raw provider responses.

---

## Generation Architecture

Implemented by `services/generation`.

Generation should be separated into stages:

```text
Requirements
→ Normalized Specification
→ Architecture Plan
→ Validated Blueprint
→ Generated Artifacts
→ Validation
→ Preview or Export
```

Generated artifacts may include:

- Architecture definition
- AWS CDK infrastructure
- TypeScript Lambda code
- Tests
- Observability
- Documentation
- Deployment configuration

Generation must use supported blueprints and validation rules.

The system should reject or adapt unsupported requirements rather than generate invalid infrastructure.

Generation providers should be replaceable and isolated from domain rules.

---

## Operational Analysis

Implemented by `services/insights`, alongside Optimization Engine below.

Operational analysis may use:

- CloudWatch logs
- CloudWatch metrics
- Resource configuration
- Deployment history
- Queue state
- Event flow
- Step Functions execution history
- Workload relationships

Analysis should produce:

- Facts
- Hypotheses
- Confidence
- Evidence
- Probable causes
- Recommended next actions

Raw telemetry should not be retained longer than necessary.

Customer CloudWatch logs originate from the customer's own application and may contain secrets or personal data the customer logged themselves. They must be scanned and redacted for likely secrets before storage or AI analysis, the same as any other sensitive data under Security.

Continuous monitoring must use configurable usage limits and must not modify customer workloads automatically.

---

## Optimization Engine

Implemented by `services/insights`, alongside Operational Analysis above. Both produce the same Finding entity, tagged by source.

Optimization should be implemented as independent checks.

Initial categories:

- Cost
- Security
- Reliability
- Performance
- Observability

Each check should define:

- Supported resource types
- Required data
- Detection logic
- Evidence
- Severity
- Impact model
- Recommendation
- Optional generated correction
- Validation rules

Checks should be versioned so results remain explainable after rules evolve.

---

## Review and Approval

Every Change Plan should move through explicit states.

Example:

```text
Draft
→ Validating
→ Ready for Review
→ Approved
→ Deploying
→ Verifying
→ Completed
```

Alternative terminal states:

```text
Rejected
Failed
Cancelled
```

Approval policy may differ by:

- Workspace
- Project
- Environment

Production should support stricter approval requirements than development.

The user approving a deployment must have the required permission at execution time.

---

## Deployment Architecture

Deployments execute in AWS CodeBuild, triggered by `services/deployment`. CodeBuild fits this job better than Lambda (no useful time limit for `npm install` plus a full CDK deploy, no 15-minute cap) or a self-managed Fargate task (no cluster to operate): it's a fully managed, pay-per-use, isolated container per run, with native support for installing dependencies and running arbitrary CLI commands. See ADR 006.

A run should:

1. Receive an immutable deployment package.
2. Assume the deployment role.
3. Install approved dependencies.
4. Run validation.
5. Run `cdk synth`.
6. Run `cdk diff`.
7. Run `cdk deploy`.
8. Capture logs and outputs.
9. Run verification.
10. Destroy the temporary execution environment.

The CodeBuild project is defined in `infrastructure/`; its buildspec and entrypoint scripts live in `services/deployment/runner/`.

Deployment requirements:

- No deployment from browser clients
- No permanent AWS credentials
- Explicit approval
- Immutable input
- Isolated execution
- Bounded execution time
- Complete logs
- Usage measurement
- Failure recovery information
- No shared CodeBuild build cache between different customers' deployments

Rollback should initially rely on:

- Native CloudFormation behavior
- Manual redeployment of the previous successful version

Automatic remediation and automatic rollback are outside the MVP.

---

### Deployment lifecycle (as implemented)

```text
approve (role-checked, validation must have passed)
  → Deployment "starting" + CodeBuild deploy run
      installing → assuming-role → synthesizing → (cdk diff) → deploying → verifying → succeeded | failed
  → CodeBuild "Build State Change" (EventBridge, default bus) → complete-deployment
      Change Plan: deploying → verifying → completed   |   deploying → failed (+ recovery guidance)
redeploy (completed plans only) → new Deployment with trigger "redeploy"
```

See ADR 027 Amendment 1 for the details and the credential-isolation rule in the runner.

## Data Architecture

Amazon DynamoDB should store operational product data.

Amazon S3 should store larger artifacts.

### DynamoDB Data

Potential records include:

- Users
- Workspaces
- Memberships
- Projects
- Environments
- AWS connections
- Repository connections
- Workload metadata
- Findings
- Change Plans
- Deployments
- Jobs
- Usage records

Table design and entity ownership are defined in Service Interaction and Data Ownership (ADR 007). The key convention (partition keys embedding entity type, one overloaded GSI1) is defined in ADR 010. The concrete access patterns for `services/identity`'s entities (User, Workspace, Membership, Project, Environment) are documented in `docs/plans/phase-3-onboard.md`; each later service documents its own access patterns in its own implementation plan as it's built.

### S3 Data

Potential objects include:

- Generated projects
- Repository snapshots
- Discovery snapshots
- Deployment packages
- Logs
- Validation reports
- Large analysis results

S3 objects should use:

- Encryption
- Tenant-aware prefixes
- Lifecycle policies
- Access controls
- Expiration where appropriate

### Data Isolation

Every tenant-owned record must include a workspace boundary.

Application services must validate tenant ownership before returning or modifying data.

Do not rely only on client-supplied workspace identifiers.

---

## AI Usage and Cost Control

There is no billing (ADR 036). Bedrock and AWS charges land in the installation's own account.

- Generation and Change Plans show an AI-estimated usage and AWS cost impact before running (informational, ADR 022).
- Continuous monitoring checks each configuration's AI usage budget (per run, per month) before spending Bedrock tokens (`packages/agent`'s `checkCreditBudget`, ADR 032).
- Operators can add an account-wide cap with AWS Budgets.

---

## Observability

Zerverless should provide:

- Structured logs
- Metrics
- Traces (AWS X-Ray, across all services — see Service Interaction and Data Ownership)
- Audit events
- Correlation identifiers
- Job progress
- Deployment logs
- Failure alerts

Every request and background operation should carry identifiers for:

- Request
- Workspace
- User
- Project
- Environment
- Job
- Deployment

Sensitive data must be redacted before logging.

Operational dashboards should cover:

- API errors
- Worker failures
- Queue depth
- Dead-letter queues
- Workflow failures
- Deployment failures
- AWS connection failures
- Authentication failures
- Sign-up rejections
- AI usage budget exhaustion

---

## Security

Security requirements include:

- Least-privilege IAM
- Temporary credentials
- Separate read and deployment roles
- Encryption in transit
- Encryption at rest
- Secret management
- Tenant isolation
- Input validation
- Output encoding
- Audit logging
- Dependency scanning
- Rate limiting
- Webhook signature validation
- No sensitive data in logs
- Secret-scanning of ingested customer telemetry (see Operational Analysis)
- Multi-factor authentication for approval and deployment permissions
- No shared build cache between customers in the deployment runner
- Explicit production approval

Secrets should be stored using managed AWS services and must not be committed to the repository.

High-risk operations should be auditable.

---

## Repository Architecture

Each backend service is a self-contained serverless unit (its own Lambda handlers, workers, and workflows), sharing only `packages/*` and the core DynamoDB table (see Service Interaction and Data Ownership). Turborepo (on top of the pnpm workspace) manages the build, test, lint, and deploy graph so that only affected apps, services, and packages are rebuilt or redeployed on a given change — with six services plus fifteen packages, rebuilding everything on every change would not scale.

The service names and one-line roles in the tree below are shorthand for quick scanning. Backend Platform and ADR 008 are the authoritative list — update those first if a service is added, renamed, or removed, then update this tree to match.

Planned monorepo structure:

```text
zerverless/
├── apps/
│   ├── platform/             # Web Platform
│   └── cli/                  # CLI (planned)
├── services/
│   ├── identity/              # authentication, workspaces, projects, environments, authorization
│   ├── connections/           # AWS account connections
│   ├── discovery/             # AWS resource discovery, workload modeling
│   ├── generation/            # AI-assisted architecture and code generation
│   ├── insights/               # operational analysis and optimization checks
│   ├── deployment/              # change plan review, approval, deployment orchestration, verification
│   │   └── runner/               # CodeBuild buildspec and entrypoint scripts (ADR 006)
├── packages/
│   ├── domain/
│   ├── contracts/
│   ├── sdk/
│   ├── aws/
│   ├── workload-model/
│   ├── blueprints/            # generation patterns, artifact composition, and their source templates
│   ├── checks/
│   ├── agent/
│   ├── auth/
│   ├── observability/
│   ├── validation/
│   ├── config/
│   ├── testing/                # shared test factories, fixtures, and mocks used across packages
│   ├── brand/                  # brand package consumed by apps, built from /brand
│   ├── http/                   # shared Lambda HTTP handler wrapper, errors, auth context
│   └── ui/                     # (planned)
├── infrastructure/            # AWS CDK app that deploys an installation (configured by zerverless.config.json)
├── tests/                      # end-to-end, infrastructure, and deployment-runner tests that span apps or services
├── tools/                      # internal developer tooling and scripts
├── brand/                      # source brand assets and guidelines
└── docs/
```

---

## Package Responsibilities

### `packages/domain`

Domain entities, policies, state transitions, and business rules.

### `packages/contracts`

API requests, responses, events, queue messages, and shared schemas.

### `packages/sdk`

Typed client used by the platform, CLI, and approved integrations.

### `packages/aws`

AWS adapters, STS access, discovery collectors, and AWS-specific helpers.

### `packages/workload-model`

Normalized serverless resource and relationship model.

### `packages/blueprints`

Supported generation patterns, artifact composition, and the source templates used to produce them.

### `packages/checks`

Operational and optimization checks.

### `packages/agent`

Shared orchestration logic for AI-assisted operations.

### `packages/auth`

Authentication helpers and authorization policies.

### `packages/observability`

Logging, metrics, tracing, and audit helpers.

### `packages/validation`

Shared validation rules and schemas.

### `packages/config`

Typed application and environment configuration.

### `packages/testing`

Factories, fixtures, mocks, and integration-test helpers.

### `packages/brand`

Reusable brand assets and design tokens for applications.

### `packages/ui`

Reusable interface components.

---

## Environment Architecture

An installation can have a `dev` and a `prod` stage, each configured in `zerverless.config.json` and deployed with `STAGE=dev|prod pnpm infra:deploy` (ADR 036). Each stage has isolated:

- AWS resources (ideally separate AWS accounts)
- Data
- Domains (optional)
- Observability
- Sign-up policy

`prod` retains data and enables termination protection; `dev` does not.

Customer project environments (`dev`, `prod`) are a separate concept: they belong to projects inside an installation and point at connected AWS accounts.

---

## Testing Strategy

Testing should include:

- Domain unit tests
- Contract tests
- API integration tests
- Worker integration tests
- AWS adapter tests
- Infrastructure assertions
- End-to-end tests
- Security tests
- Deployment-runner tests

Critical flows include:

- Authentication
- Workspace authorization
- AWS account connection
- Discovery
- Generation
- Operational analysis
- Optimization
- Approval
- Deployment
- Sign-up gating

Production resources must not be used for automated tests.

---

## Scalability

The architecture should scale by:

- Keeping APIs stateless
- Using queues for burst absorption
- Isolating long-running work
- Partitioning data by tenant-aware access patterns
- Limiting concurrency for customer AWS operations
- Applying backpressure
- Using idempotent processing
- Caching only where correctness is preserved

Initial implementation should favor correctness and observability over premature optimization.

---

## Failure Handling

Every asynchronous operation should support:

- Retries
- Timeouts
- Idempotency
- Partial-progress recording
- Dead-letter handling
- User-visible errors
- Recovery guidance
- Correlation identifiers

Operations must distinguish between:

- User configuration errors
- Permission errors
- External service failures
- Validation failures
- Internal system failures
- AI usage budget exhaustion

Errors shown to users should be actionable and must not expose sensitive internal details.

---

## Technical Constraints

The MVP is constrained to:

- AWS
- AWS serverless workloads
- AWS CDK
- TypeScript for generated Lambda code
- TypeScript for infrastructure
- `dev` and `prod` customer environments
- One region per customer environment
- Manual approval before deployment
- Temporary cross-account AWS credentials
- Supported AWS services and validated patterns

The architecture should remain extensible, but unsupported future capabilities must not complicate the MVP unnecessarily.

---

## Open Architecture Decisions

The following decisions should be resolved and recorded in `docs/decisions/` before their implementation becomes blocking:

- Artifact-retention periods
- Raw telemetry-retention policy
- AI model routing and fallback strategy
- GitHub synchronization strategy
- Notification channels
- Recommended account structure for self-hosted installations
- Regional launch scope
- Backup and disaster-recovery policy
