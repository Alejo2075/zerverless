# Zerverless Product Definition

## Summary

Zerverless is an open-source (Apache-2.0), self-hosted, AI-powered engine for creating, operating, and optimizing AWS serverless applications.

It brings application development, infrastructure, operations, optimization, and deployment into one product while keeping users in control of every important change. Each team deploys its own installation with AWS CDK into its own AWS account; nothing runs on infrastructure operated by anyone else (ADR 036).

Zerverless is maintained by Zerverless, an AWS serverless consultancy, which uses it in client engagements and offers setup and support. The consultancy's website lives in a separate repository.

> **Create, operate, and optimize AWS serverless applications from one place using AI.**

## Mission

Make AWS serverless development and operations simpler, safer, and more accessible without hiding the underlying infrastructure or removing user control.

AI powers creation, discovery, operation, and optimization end to end. Users review, approve, and control every important change.

## Terminology

- **Application**: the logical software system being built — code, architecture, and infrastructure definitions.
- **Project**: the container in Zerverless for one deployable application, its environments, and its history.
- **Workload**: the deployed, running instance of an application in a real AWS account.

## Target Users

Zerverless is designed for teams that run it themselves:

- Individual AWS developers
- AWS consultants and freelancers (including the Zerverless consultancy itself)
- Startups
- Small and medium engineering teams
- Internal cloud and platform teams

Large enterprises, regulated organizations, and advanced AWS governance are future users, not the initial focus.

## Problems

Building and managing AWS serverless applications requires knowledge across:

- Architecture
- Application code
- Infrastructure as Code
- IAM permissions
- Deployments
- Logs and metrics
- Distributed-system troubleshooting
- Security
- Cost optimization
- Reliability

Existing development and cloud-management tools usually cover only part of this lifecycle.

Zerverless uses AI to connect these activities into one controlled experience.

## Value Proposition

Zerverless allows users to:

1. Create a new serverless application or connect an existing one.
2. Understand its architecture and deployed state using AI.
3. Detect operational and architectural problems using AI.
4. Generate application and infrastructure changes using AI.
5. Review the exact proposed changes.
6. Approve and deploy safely.
7. Verify the result.

## Product Capabilities

### Create

Create uses AI to generate AWS serverless applications from user requirements.

Users may generate any of the following individually, or as a complete project combining all of them:

- Architecture
- AWS CDK infrastructure
- Lambda application code
- Tests
- Observability
- Documentation
- Deployment configuration

Architectures may be customized, but they must use supported AWS services and validated serverless patterns.

Unsupported, unsafe, or incompatible requirements must be rejected or redesigned with an explanation.

### Connect

Users can connect:

- GitHub repositories
- Existing AWS CDK applications
- One or more AWS accounts
- Existing AWS serverless workloads

An AWS account is not required to generate or export a project, but it is required to discover, operate, optimize, and deploy real workloads.

For connected GitHub repositories, Zerverless can open pull requests for generated changes. Merging remains a manual user action.

### Discover

Zerverless can discover supported resources from connected AWS accounts and uses AI to build an operational model of an application.

The source-of-truth model is hybrid:

- Git and AWS CDK represent the desired state.
- AWS represents the deployed state.
- Zerverless compares both and detects differences.

Discovery does not guarantee complete reconstruction of missing source code or unmanaged infrastructure.

### Operate

Operate uses AI to help users understand the current behavior of a workload through:

- Logs
- Metrics
- Errors
- Deployments
- Resource configuration
- Queues
- Events
- Workflows

Zerverless can explain failures, correlate incidents with recent changes, identify likely causes, show supporting evidence, and recommend next actions.

An optional continuous monitoring agent may detect meaningful findings within a configurable AI usage budget.

The monitoring agent cannot automatically modify workloads in the MVP.

### Optimize

Optimize uses AI to identify opportunities related to:

- Cost
- Security
- Reliability
- Performance
- Scalability
- Observability

For each finding, Zerverless should:

1. Detect the problem.
2. Show supporting evidence.
3. Explain its impact.
4. Recommend a correction.
5. Generate the required changes.
6. Wait for review and approval.

Zerverless does not automatically apply optimizations in the MVP.

## Core Product Loop

```text
Create or Connect
→ Discover
→ Operate or Optimize
→ Generate Change Plan
→ Review
→ Approve
→ Deploy
→ Verify
```

The MVP must support this complete loop, even if each capability initially has limited depth.

## Product Model

### Workspaces

Zerverless supports personal and shared workspaces.

Initial roles:

- Owner — full control, including workspace settings and membership
- Admin — manage projects, connections, and approval permissions
- Member — use projects within the approval permissions granted to them

### Projects

Each project represents one deployable AWS serverless application.

A project contains:

- One primary repository
- Additional connected repositories (optional, for multi-repo applications)
- Environments
- Connected AWS resources
- Findings
- Change Plans
- Deployment history
- Usage records

### Environments

The MVP supports:

- `dev`
- `prod`

Each environment has:

- One AWS account
- One AWS region
- Independent configuration
- Independent deployment permissions
- Independent approval requirements

There is no automatic promotion from `dev` to `prod`.

### AWS Accounts

Each workspace can connect multiple AWS accounts and assign them to environments. The installation runs in one AWS account (its "home" account); connected workload accounts trust that account through the cross-account roles in ADR 004/014.

### Installations and Access

An installation is one deployment of the engine (per stage) in one AWS account and region, configured in `zerverless.config.json`. Sign-up is invite-only by default: an email may create an account only if it is an installation admin, belongs to an allowed domain, or has a pending workspace invitation. Workspaces remain the unit of collaboration inside an installation — for example, one per client for a consultancy.

Read and deployment permissions remain separate.

## Supported Technologies

The initial supported AWS services are:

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

The MVP generates:

- Lambda application code in TypeScript
- Infrastructure using AWS CDK in TypeScript

The application generation system must allow additional Lambda runtimes to be added later.

AWS CDK is the only supported Infrastructure as Code framework for the MVP.

## Change Plans

A Change Plan is the AI-generated proposal for a change, presented for user review and approval before deployment.

It may include:

- Application code changes
- AWS CDK changes
- Configuration changes
- IAM changes
- Affected resources
- Infrastructure diff
- Validation results
- Expected impact
- Estimated AWS cost impact (the change to the customer's own AWS bill)
- Estimated AI usage (the Bedrock cost this action will incur in the installation's account)
- Deployment steps
- Verification steps
- Rollback information

Approval permissions are configurable by project and environment.

Production may have stricter permissions than development.

## Deployment Principles

All deployments require explicit approval.

Zerverless must show users what will change before deployment.

The MVP supports:

- Validation before deployment
- Review of application and infrastructure changes
- Manual approval
- Deployment verification
- Native CloudFormation rollback
- Manual redeployment of the previous successful version

Automatic deployment and automatic rollback are outside the MVP.

## Cost Model

Zerverless is free software. There are no plans, subscriptions, credits for sale, or billing (ADR 036).

Running an installation incurs normal AWS charges in the installation's own account — mostly Bedrock tokens, plus Lambda, DynamoDB, Step Functions, CodeBuild, S3, and CloudFront at pay-per-use rates. Workloads in connected accounts are billed to those accounts as usual.

### AI Usage Budgets

Actions that call Bedrock show an estimate before they run. Continuous monitoring is capped by a per-configuration AI usage budget (per run and per month), counted in internal usage units — not money (ADR 032). Bedrock spend can also be capped account-wide with AWS Budgets.

### Usage Visibility

Users see:

- Estimated AI usage before generation and Change Plans
- Estimated AWS cost impact of proposed infrastructure changes
- Monitoring runs and usage units consumed against each budget

Basic navigation and reviewing existing results never call Bedrock.

## MVP Scope

The MVP includes:

- Application creation
- AWS account connection
- GitHub repository integration
- Existing CDK project import
- Existing workload connection
- AWS workload discovery
- On-demand operational diagnosis
- Optional continuous monitoring
- Optimization findings
- Generated corrections
- Change Plans
- Manual approval
- Managed deployments
- Deployment verification
- AI usage estimates and monitoring budgets
- Self-hosted deployment with AWS CDK and invite-only sign-up

## Explicit Exclusions

The MVP does not include:

- Cloud providers other than AWS
- General-purpose non-serverless infrastructure
- Terraform
- AWS SAM as generated Infrastructure as Code
- Pulumi
- Lambda generation in languages other than TypeScript
- Automatic remediation
- Automatic deployment
- Automatic production promotion
- Automatic pull-request merging
- Full CI/CD orchestration
- AWS Organizations
- Multi-region environments
- A hosted, multi-tenant SaaS offering
- Billing, plans, or payments
- Enterprise SSO and SCIM
- Advanced compliance management
- Fully autonomous incident response
- Automatic health-based rollback

## Product Principles

### User Control

Important infrastructure and application changes require review and approval.

### Explain Before Acting

Zerverless explains what it found, why it matters, what it proposes, and what may change.

### Correctness

Unsupported or unsafe architectures should be rejected or redesigned rather than generated without validation.

### AWS-Native

Users retain access to their application code, AWS CDK, Git history, AWS resources, and deployment information.

### Evidence-Based Findings

Operational conclusions and recommendations should show supporting evidence and communicate uncertainty.

### Least Privilege

AWS access should use temporary credentials and the minimum permissions required.

### Transparent Cost

AI actions and proposed infrastructure changes should show their estimated cost before they run.

### Progressive Adoption

Users can begin with generation or read-only discovery and add deployment permissions later.

## Success Metrics

### Primary Metric

**Completed product loops**

A completed product loop occurs when a user completes the full [Core Product Loop](#core-product-loop) end to end:

```text
Create or Connect
→ Discover
→ Operate or Optimize
→ Generate Change Plan
→ Review
→ Approve
→ Deploy successfully
→ Verify
```

### Secondary Metrics

- Successful deployments
- Weekly active workspaces
- Active self-hosted installations

### Supporting Metrics

- Time to first application
- Time to first AWS connection
- Time to first finding
- Time to first successful deployment
- Change acceptance rate
- Deployment success rate
- Time from clone to a working installation

## Open Questions

- Default AI usage budgets
- Initial operational diagnostic scenarios
- Initial optimization checks
- Supported AWS regions at launch
- Data-retention periods
- Production approval requirements
- Notification channels
- Monitoring limits
