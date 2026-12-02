#!/usr/bin/env bash
# Assumes the connected account's deploy role (ADR 004/014) and stores the
# temporary credentials as the named profile "deploy-target". Only the CDK
# and verification commands use that profile (AWS_PROFILE=deploy-target);
# everything else — including report-status.sh's DynamoDB writes to the
# installation's table — keeps using the CodeBuild project's own role.
# Exporting the credentials into the shell instead would make those writes
# run as the customer's role and fail.
set -euo pipefail

creds=$(aws sts assume-role \
  --role-arn "$DEPLOY_ROLE_ARN" \
  --external-id "$EXTERNAL_ID" \
  --role-session-name "zerverless-deploy-${DEPLOYMENT_SK//[^a-zA-Z0-9_.@-]/-}" \
  --duration-seconds 3600 \
  --query "Credentials" \
  --output json)

aws configure set aws_access_key_id "$(echo "$creds" | jq -r .AccessKeyId)" --profile deploy-target
aws configure set aws_secret_access_key "$(echo "$creds" | jq -r .SecretAccessKey)" --profile deploy-target
aws configure set aws_session_token "$(echo "$creds" | jq -r .SessionToken)" --profile deploy-target
aws configure set region "$REGION" --profile deploy-target
