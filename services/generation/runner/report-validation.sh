#!/usr/bin/env bash
# Runs each validation check independently, capturing pass/fail + a message
# per check rather than aborting the whole build on the first failure (ADR
# 026). Always exits 0 — a failed typecheck/tests/synth is data for the user, not
# a CodeBuild build failure; store-generated-project.ts decides the
# GeneratedProject's ready/failed status from this JSON, not the build's
# own exit code. Only a genuinely broken project (couldn't install at all)
# should ever fail the build itself — that happens earlier, in the install
# phase, before this script ever runs.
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
# validation-results/, never next to the project files.
aws s3 cp /tmp/validation-result.json "s3://${ARTIFACTS_BUCKET}/${VALIDATION_RESULT_KEY}"
exit 0
