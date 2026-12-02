# ADR 024: Generated File Content Lives in S3; DynamoDB Holds Only the Manifest

## Status

Accepted

## Context

`GenerationWorkflow` produces a full generated project — a CDK app, Lambda handlers, tests, and a README — potentially dozens of files totaling well beyond typical Step Functions state-transfer sizes. Discovery (Phase 5, ADR 018/019's era) already hit this exact problem: passing full collected-resource payloads through Step Functions state and into DynamoDB directly risked the 256KB Step Functions state-size limit and DynamoDB item-size limit, and the fix was to store bulk content in S3 and keep only lightweight references in state and in the database.

The same shape of problem applies here, at larger scale: a generated project's total file content is routinely far larger than a single collected-resource payload ever was.

## Decision

Each `GenerationWorkflow` Lambda that produces files (`compose(spec)`'s output, rendered by `packages/blueprints`) writes those files' content **directly to S3** (`generated/{workspaceId}/{generatedProjectId}/...` in the `GenerationArtifactsBucket`) as it produces them, and returns only a manifest — `{path, sizeBytes}[]` — to Step Functions state. `GeneratedProject.files` in DynamoDB stores that same manifest only; it never stores file content.

- Reading a specific file's content (`GET .../files/{path}`, used by the platform UI's file preview) returns a short-lived presigned S3 `GetObject` URL (`downloadUrl`), not inline content — the browser fetches the file directly from S3, never proxied through a Lambda.
- Downloading the whole project (`GET .../download`) returns a presigned URL to a zip built server-side (via the `archiver` package) and cached in S3 (`GeneratedProject.zipS3Key`) rather than re-zipped on every download request.

## Consequences

### Positive

- No risk of hitting Step Functions' 256KB state-size limit or DynamoDB's 400KB item-size limit regardless of how large a generated project grows.
- Presigned URLs mean file content never round-trips through a Lambda's own memory/bandwidth for reads — cheaper and faster for both single-file preview and whole-project download.
- Directly reuses a pattern the codebase has already validated once (Discovery), rather than inventing a new one.

### Negative

- Every file read is now two round-trips from the client's perspective (get the presigned URL, then fetch it) instead of one — accepted, since it avoids proxying potentially large payloads through the platform's own API.
- The zip cache (`zipS3Key`) means a `GeneratedProject`'s downloadable zip reflects the files as they were when first zipped; there's no re-generation-in-place flow in Phase 6 that would make this a stale-cache concern in practice (a failed/changed generation produces a new `GeneratedProject`, not an edit to an existing one).

## Follow-up

- None specific to this phase — this is the same lesson as ADR 018/019, applied at a larger scale; future services producing bulk content should default to this pattern rather than re-litigating it.
