#!/usr/bin/env bash
# Identical to services/generation/runner/report-validation.sh — always
# exits 0 (a failed typecheck/tests/synth is data for the review screen, not a
# CodeBuild build failure); mark-change-plan-ready-for-review.ts decides the
# ChangePlan's ready-for-review/failed status from this JSON.
set +e

messages=()
typecheck_passed=true
synth_passed=true

tsc_output=$(npx tsc --noEmit 2>&1)
if [ $? -ne 0 ]; then
  typecheck_passed=false
  messages+=("TypeScript check failed: ${tsc_output}")
fi

tests_passed=true
if jq -e '.scripts.test' package.json >/dev/null 2>&1; then
  test_output=$(CI=true npm test --silent 2>&1)
  if [ $? -ne 0 ]; then
    tests_passed=false
    messages+=("Tests failed: ${test_output}")
  fi
else
  tests_passed=false
  messages+=("No test script found in package.json — generated projects must include tests.")
fi

synth_output=$(npx cdk synth 2>&1)
if [ $? -ne 0 ]; then
  synth_passed=false
  messages+=("cdk synth failed: ${synth_output}")
fi

if [ ${#messages[@]} -eq 0 ]; then
  messages+=("All checks passed.")
fi

messages_json=$(printf '%s\n' "${messages[@]}" | jq -R . | jq -s .)

cat > /tmp/validation-result.json <<EOF
{
  "cdkSynthPassed": ${synth_passed},
  "typeCheckPassed": ${typecheck_passed},
  "testsPassed": ${tests_passed},
  "messages": ${messages_json}
}
EOF

# Per-execution key from the workflow — this role can only write under
# validation-results/, never next to the plan's files.
aws s3 cp /tmp/validation-result.json "s3://${ARTIFACTS_BUCKET}/${VALIDATION_RESULT_KEY}"
exit 0
