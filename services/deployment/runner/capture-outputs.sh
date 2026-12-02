#!/usr/bin/env bash
# Flattens `cdk deploy --outputs-file`'s output into Deployment.outputs
# ({key,value}[]) and marks the deployment succeeded — same direct-DynamoDB-
# write approach as report-status.sh.
set -euo pipefail

outputs_file="$1"
now="$(date -u +%Y-%m-%dT%H:%M:%SZ)"

if [ -f "$outputs_file" ]; then
  outputs_list=$(jq -c '
    [ to_entries[] | .value | to_entries[] | {"M": {"key": {"S": .key}, "value": {"S": (.value | tostring)}}} ]
  ' "$outputs_file")
else
  outputs_list="[]"
fi

aws dynamodb update-item \
  --table-name "$TABLE_NAME" \
  --key "{\"PK\":{\"S\":\"$DEPLOYMENT_PK\"},\"SK\":{\"S\":\"$DEPLOYMENT_SK\"}}" \
  --update-expression "SET #status = :status, completedAt = :completedAt, outputs = :outputs" \
  --expression-attribute-names '{"#status":"status"}' \
  --expression-attribute-values "{\":status\":{\"S\":\"succeeded\"},\":completedAt\":{\"S\":\"$now\"},\":outputs\":{\"L\":$outputs_list}}" \
  >/dev/null
