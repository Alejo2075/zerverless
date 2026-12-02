#!/usr/bin/env bash
# Post-deployment verification (Phase 7): every stack in the synthesized
# cloud assembly must exist in the connected account and be in a *_COMPLETE
# state that isn't a rollback. Writes Deployment.verificationStatus to the
# installation's table with the runner's own role, then exits non-zero on
# failure so post_build reports the deployment as failed.
set -euo pipefail

cloud_assembly="${1:-cdk.out}"
failed=0

stacks=$(jq -r '.artifacts | to_entries[] | select(.value.type == "aws:cloudformation:stack") | (.value.properties.stackName // .key)' "$cloud_assembly/manifest.json")

for stack in $stacks; do
  status=$(AWS_PROFILE=deploy-target aws cloudformation describe-stacks \
    --stack-name "$stack" --query "Stacks[0].StackStatus" --output text 2>/dev/null || echo "MISSING")
  case "$status" in
    CREATE_COMPLETE|UPDATE_COMPLETE|IMPORT_COMPLETE)
      echo "verified: $stack ($status)" ;;
    *)
      echo "verification failed: $stack ($status)" >&2
      failed=1 ;;
  esac
done

result="passed"
if [ "$failed" -ne 0 ]; then result="failed"; fi

aws dynamodb update-item \
  --table-name "$TABLE_NAME" \
  --key "{\"PK\":{\"S\":\"$DEPLOYMENT_PK\"},\"SK\":{\"S\":\"$DEPLOYMENT_SK\"}}" \
  --update-expression "SET verificationStatus = :v" \
  --expression-attribute-values "{\":v\":{\"S\":\"$result\"}}" \
  >/dev/null

exit "$failed"
