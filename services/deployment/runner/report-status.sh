#!/usr/bin/env bash
# Writes Deployment.status directly via the CodeBuild project's own
# execution role — scoped by dynamodb:LeadingKeys to the DEPLOYMENT key
# pattern only (ADR 027, generalizing ADR 022's precedent). No callback to
# services/deployment's API.
set -euo pipefail

status="$1"

aws dynamodb update-item \
  --table-name "$TABLE_NAME" \
  --key "{\"PK\":{\"S\":\"$DEPLOYMENT_PK\"},\"SK\":{\"S\":\"$DEPLOYMENT_SK\"}}" \
  --update-expression "SET #status = :status" \
  --expression-attribute-names '{"#status":"status"}' \
  --expression-attribute-values "{\":status\":{\"S\":\"$status\"}}" \
  >/dev/null

if [ "$status" = "failed" ]; then
  aws dynamodb update-item \
    --table-name "$TABLE_NAME" \
    --key "{\"PK\":{\"S\":\"$DEPLOYMENT_PK\"},\"SK\":{\"S\":\"$DEPLOYMENT_SK\"}}" \
    --update-expression "SET completedAt = :completedAt, #err = :err" \
    --expression-attribute-names '{"#err":"error"}' \
    --expression-attribute-values "{\":completedAt\":{\"S\":\"$(date -u +%Y-%m-%dT%H:%M:%SZ)\"},\":err\":{\"M\":{\"reason\":{\"S\":\"build-failed\"},\"message\":{\"S\":\"The deploy run failed — see CodeBuild logs for details.\"}}}}" \
    >/dev/null
fi
