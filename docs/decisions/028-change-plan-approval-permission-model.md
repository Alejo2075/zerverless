# ADR 028: Change Plan Approval-Permission Model

## Status

Accepted

## Context

`docs/product.md`'s Change Plan section states: *"Approval permissions are configurable by project and environment. Production may have stricter permissions than development."* ADR 005 already established that every deployment requires explicit human approval — this ADR specifies *who* is allowed to give that approval, since "explicit approval" is meaningless as a security boundary if anyone with any access to a workspace can grant it.

`packages/domain/src/membership.ts` already defines a three-tier `WorkspaceRole` (`owner > admin > member`) with a `hasAtLeastRole` helper, used elsewhere for management actions (`canManageMembers`, `canCreateProject` both require `admin`). No per-project or per-environment role override exists anywhere in the domain model today — introducing one would be a larger authorization-model change than this phase needs, and `docs/product.md`'s own wording ("approval permissions are configurable") is listed as a capability to build toward, not a requirement that the first working version must already expose as user-configurable UI.

## Decision

`services/deployment`'s `approve-change-plan.ts` enforces a fixed, environment-scoped rule rather than a fully configurable one:

- Approving a Change Plan for `environmentName: "dev"` requires at least the `"member"` workspace role — the same minimum every other write action in the platform already requires.
- Approving a Change Plan for `environmentName: "prod"` requires at least the `"admin"` workspace role — "production has stricter permissions than development" made concrete with the roles that already exist, rather than inventing new ones.
- The check happens **server-side**, inside the handler, using the caller's role resolved from `Membership` the same way `requireWorkspaceContext` already resolves it for every other endpoint — never trusted from client input.
- Rejecting a Change Plan uses the same "member" floor as every other write action (rejecting is lower-risk than approving — it stops a deploy rather than starting one).

This is deliberately not yet "configurable by project and environment" in the sense of a settings UI — it is a fixed policy using the roles that already exist, satisfying the "production stricter than development" requirement without introducing a new permission model this phase doesn't otherwise need.

## Consequences

### Positive

- No new domain concepts, no new UI, no new DynamoDB entity — reuses `Membership`/`WorkspaceRole` exactly as every other authorization check in the app already does.
- The stricter production bar is real and enforced server-side from day one, not deferred entirely.

### Negative

- A workspace cannot yet grant a specific member "can approve dev but not prod" independent of their overall workspace role, nor can it grant a non-admin member prod-approval rights — both are real limitations if a workspace wants finer-grained control than the three built-in roles provide.
- If a future phase needs true per-project/per-environment approval configuration (e.g. a dedicated "approvers" list), this fixed rule will need to be replaced with a lookup against that configuration instead of a flat role check.

## Follow-up

- Revisit if a workspace's actual usage shows the fixed owner/admin/member floor is too coarse — the natural extension is a per-project or per-environment `approverRoles`/`approverUserIds` field, checked in the same place this ADR's fixed rule lives today, so the change is additive rather than a rewrite.
