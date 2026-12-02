# Zerverless Design System

## Purpose

Visual and interaction rules for the Zerverless console (`apps/platform`), the only user interface in this repository.

Official logos and brand assets are stored in `brand/`. The consultancy's public website, with its own marketing components (folded-paper cards, CTA banners), lives in a separate repository and shares the same brand (ADR 036).

## Design Direction

Zerverless should feel:

- Minimal
- Technical
- Clear
- Reliable

The console is a tool for reviewing and approving changes to real AWS accounts: clarity and evidence beat decoration.

## Foundation: AWS Cloudscape

The console uses [Cloudscape](https://cloudscape.design) components, themed with the brand colors in `apps/platform/src/theme/cloudscape-theme.ts`. Prefer an existing Cloudscape component over a custom one; when a custom component is unavoidable, build it from Cloudscape design tokens.

## Brand and Semantic Colors

Canonical color tokens live in `brand/colors/tokens.css`; `packages/brand` generates them as TypeScript (`tokens.generated.ts`) for the Cloudscape theme. Never hardcode hex values or redeclare tokens.

- Brand red is for primary actions and brand moments only — not for errors.
- Status uses Cloudscape's semantic status colors (success, warning, error, info), never brand color.

## Typography

Inter (`@fontsource-variable/inter`), applied through the Cloudscape theme. Use Cloudscape's `Header`, `Box variant`, and text components for hierarchy instead of custom font sizes.

## Interaction Rules

- Every action that changes an AWS account goes through a Change Plan review screen with an explicit Approve/Reject — never a one-click deploy.
- Show AI-estimated usage and AWS cost impact next to the action that incurs it.
- Destructive actions (delete workspace, remove member, revoke invitation) require confirmation.
- Long-running work (discovery, generation, validation, deployment) shows status and progress, and survives a page reload.

## Accessibility

Interfaces should:

- Use semantic HTML
- Support keyboard navigation
- Include visible focus states
- Maintain readable contrast
- Use labels for form controls
- Avoid using color as the only state indicator
- Provide accessible names for icon-only controls
- Respect reduced-motion preferences

## Avoid

- Custom components where a Cloudscape component exists
- Brand red for status or errors
- Hiding evidence or diffs behind extra clicks on approval screens
- Modified or redrawn brand assets
