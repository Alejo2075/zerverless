# ADR 019: Phase 5 Drift Detection Compares AWS State Against CloudFormation's Own Record, Not Git

## Status

Accepted

## Context

`docs/roadmap.md`'s Phase 5 (Discover) Done criteria include: "Git and AWS state can be compared" and "Meaningful drift can be identified and explained." Read literally, this implies parsing or executing a customer's Git-hosted CDK project and diffing it against live AWS state.

That reading conflicts with what actually exists at this point in the build order (`docs/roadmap.md` → Development Order: `Connect → Discover → Create → Deploy`):

- GitHub repository connection was explicitly descoped from Phase 4 (see ADR 016's amendment) — no service has any repository access at all yet.
- `services/generation` (Phase 6) is what first produces or imports a CDK project Zerverless tracks.
- `services/deployment` (Phase 7) is what first executes `cdk synth`/`cdk diff` against a customer's actual infrastructure-as-code.

Building Git/CDK-repository parsing in Phase 5 would mean building ahead of its own dependencies — exactly what `CLAUDE.md` and the roadmap's phase ordering warn against ("don't build ahead of it without being asked"). It would also duplicate work Phase 6/7 will need to do anyway once there's a real generated or imported CDK app to compare against.

## Decision

**Phase 5's drift detection compares live AWS state against CloudFormation's own record of what it last deployed** — not against a Git repository. Concretely:

- For each CloudFormation stack found in a connected account/region, use `DescribeStackResources` and the stack's own template body as the "desired state" baseline.
- Use CloudFormation's native `DetectStackDrift` / `DescribeStackResourceDrifts` APIs as the primary drift signal — these already do resource-by-resource comparison against the last-deployed template, which is exactly what's needed and requires no custom diffing logic.
- Resources with no corresponding CloudFormation stack at all (created outside IaC, or belonging to a stack in an unmonitored region) are reported as `"unmanaged"` rather than compared against anything.

The roadmap's "existing CDK project import" (Phase 5 Build list) is scoped narrowly to: **reading a stack's template body from CloudFormation and storing it as the desired-state baseline** — not cloning, parsing, or synthesizing a customer's repository. "Git and AWS state can be compared" is satisfied at the CloudFormation-template level: the template CloudFormation holds *is* the deployed artifact of whatever Git-tracked CDK/IaC produced it, even though Phase 5 never touches the Git repository directly.

True Git-repository-to-AWS comparison (e.g. diffing an un-deployed local branch against production) is deferred to whichever of Phase 6 (Create) or Phase 7 (Deploy) first has both a tracked repository and a `cdk diff`-capable execution environment.

## Consequences

### Positive

- No new dependency on repository access in a phase that has none — Phase 5 stays buildable with only what Phase 4 already delivered (a validated AWS connection with a read role).
- `DetectStackDrift` is a mature, AWS-maintained comparison — Zerverless doesn't reimplement resource-level diffing logic that CloudFormation already does correctly.
- The scope is honest: findings say "this drifted from what CloudFormation deployed," not "this drifted from your Git branch," which is a claim Phase 5 has no way to actually back up.

### Negative

- A customer whose CDK app was never actually deployed via CloudFormation (unlikely, given ADR 002's CDK-only IaC rule, but possible for hand-run `cdk deploy` outside any tracked pipeline) still gets useful drift data — CloudFormation's stack record exists regardless of who ran `cdk deploy`. The gap is narrower than "no Git access" makes it sound.
- Resources genuinely created and managed outside of any CloudFormation stack (manually via console/CLI) can only ever be reported as `"unmanaged"`, never diffed against an intended state — there is no baseline to compare them to until a later phase associates them with generated IaC.

## Follow-up

- Revisit this scope once Phase 6/7 land: if Discover's drift model needs to also compare against a Git-tracked-but-not-yet-deployed CDK app, that's a new capability layered on top of this ADR's CloudFormation-based baseline, not a replacement for it.
