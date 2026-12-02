import Alert from "@cloudscape-design/components/alert";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import Container from "@cloudscape-design/components/container";
import CopyToClipboard from "@cloudscape-design/components/copy-to-clipboard";
import FormField from "@cloudscape-design/components/form-field";
import Header from "@cloudscape-design/components/header";
import Input from "@cloudscape-design/components/input";
import SpaceBetween from "@cloudscape-design/components/space-between";
import { useQueryClient } from "@tanstack/react-query";
import type { AwsConnectionSetupResponse } from "@zerverless/contracts";
import { ApiError } from "@zerverless/sdk";
import { useState } from "react";

import { connectionsClient } from "../lib/sdk";

import { ValidationReport } from "./validation-report";

interface ConnectionSetupProps {
  setup: AwsConnectionSetupResponse;
  workspaceId: string;
  /** Called once validation reaches `connected` or `degraded` for the first time. */
  onValidated?: () => void;
}

/**
 * The shared middle of the connection flow — launch the CloudFormation
 * template, paste the resulting role ARNs back, then validate. Used both by
 * the creation wizard (new.tsx) and the detail page ($connectionId.tsx),
 * since a failed or role-changed connection has to walk this same path again.
 */
export function ConnectionSetup({
  setup: initialSetup,
  workspaceId,
  onValidated,
}: ConnectionSetupProps) {
  const queryClient = useQueryClient();
  const [setup, setSetup] = useState(initialSetup);
  const [readRoleArn, setReadRoleArn] = useState("");
  const [deploymentRoleArn, setDeploymentRoleArn] = useState("");
  const [savingRoles, setSavingRoles] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [validating, setValidating] = useState(false);
  const [validateError, setValidateError] = useState<string | null>(null);

  const hasRoles = Boolean(setup.connection.readRoleArn);

  async function handleSaveRoles(): Promise<void> {
    setSaveError(null);
    if (!readRoleArn.trim()) {
      setSaveError("Paste the read access ID from the AWS Console first.");
      return;
    }
    setSavingRoles(true);
    try {
      const updated = await connectionsClient.updateAwsConnection(
        workspaceId,
        setup.connection.id,
        {
          readRoleArn,
          deploymentRoleArn: deploymentRoleArn.trim() ? deploymentRoleArn : undefined,
        },
      );
      setSetup(updated);
    } catch (error) {
      setSaveError(error instanceof ApiError ? error.message : "Could not save the role ARNs.");
    } finally {
      setSavingRoles(false);
    }
  }

  async function handleValidate(): Promise<void> {
    setValidateError(null);
    setValidating(true);
    try {
      const updated = await connectionsClient.validateAwsConnection(
        workspaceId,
        setup.connection.id,
      );
      setSetup((current) => ({ ...current, connection: updated }));
      await queryClient.invalidateQueries({ queryKey: ["aws-connections", workspaceId] });
      if (updated.status === "connected" || updated.status === "degraded") {
        onValidated?.();
      }
    } catch (error) {
      setValidateError(error instanceof ApiError ? error.message : "Validation failed to run.");
    } finally {
      setValidating(false);
    }
  }

  return (
    <SpaceBetween size="l">
      <Container header={<Header variant="h2">1. Create access in AWS</Header>}>
        <SpaceBetween size="m">
          <Box color="text-body-secondary">
            This opens the AWS Console and sets up temporary, revocable access for Zerverless —
            nothing else in your account is touched, and no permanent keys are stored.
          </Box>
          <Button
            iconAlign="right"
            iconName="external"
            onClick={() => window.open(setup.launchStackUrl, "_blank", "noopener,noreferrer")}
            variant="primary"
          >
            Open AWS Console
          </Button>
        </SpaceBetween>
      </Container>

      <Container header={<Header variant="h2">2. Confirm the connection</Header>}>
        <SpaceBetween size="m">
          <Box color="text-body-secondary">
            Once the AWS Console finishes, it'll show you two IDs — copy each one back here.
          </Box>
          <FormField
            constraintText="Look for it on the stack's Outputs tab in AWS."
            errorText={saveError}
            label="Read access ID"
          >
            <Input
              onChange={(event) => setReadRoleArn(event.detail.value)}
              placeholder={setup.expectedReadRoleArn}
              value={readRoleArn || setup.connection.readRoleArn || ""}
            />
          </FormField>
          <FormField
            constraintText="Optional — leave blank if you only want Zerverless to look, not deploy."
            label="Deploy access ID"
          >
            <Input
              onChange={(event) => setDeploymentRoleArn(event.detail.value)}
              placeholder={setup.expectedDeploymentRoleArn}
              value={deploymentRoleArn || setup.connection.deploymentRoleArn || ""}
            />
          </FormField>
          <Button loading={savingRoles} onClick={() => void handleSaveRoles()}>
            Save
          </Button>
        </SpaceBetween>
      </Container>

      <Container header={<Header variant="h2">3. Test it works</Header>}>
        <SpaceBetween size="m">
          {!hasRoles && <Alert type="info">Save the read access ID above first.</Alert>}
          {validateError && <Alert type="error">{validateError}</Alert>}
          <Button disabled={!hasRoles} loading={validating} onClick={() => void handleValidate()}>
            Test connection
          </Button>
          {setup.connection.lastValidation && (
            <ValidationReport report={setup.connection.lastValidation} />
          )}
        </SpaceBetween>
      </Container>

      <ExternalIdReveal externalId={setup.connection.externalId} />
    </SpaceBetween>
  );
}

/** Hidden by default — it's a shared secret with the customer's trust policy, not something to display casually. */
function ExternalIdReveal({ externalId }: { externalId?: string }) {
  const [revealed, setRevealed] = useState(false);
  if (!externalId) return null;

  return (
    <Box color="text-body-secondary" fontSize="body-s">
      {revealed ? (
        <CopyToClipboard
          copyButtonAriaLabel="Copy external ID"
          copyErrorText="External ID failed to copy"
          copySuccessText="External ID copied"
          textToCopy={externalId}
        />
      ) : (
        <Button onClick={() => setRevealed(true)} variant="inline-link">
          Show external ID
        </Button>
      )}
    </Box>
  );
}
