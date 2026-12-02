import Alert from "@cloudscape-design/components/alert";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import Select from "@cloudscape-design/components/select";
import type { SelectProps } from "@cloudscape-design/components/select";
import SpaceBetween from "@cloudscape-design/components/space-between";
import StatusIndicator from "@cloudscape-design/components/status-indicator";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { AwsConnectionResponse, EnvironmentResponse } from "@zerverless/contracts";
import { ApiError } from "@zerverless/sdk";
import { useState } from "react";

import { identityClient } from "../lib/sdk";

interface EnvironmentAssignmentProps {
  workspaceId: string;
  projectId: string;
  environment: EnvironmentResponse;
  /** Only connections usable for reading/deploying (ADR 004: connected or degraded). */
  connections: AwsConnectionResponse[];
}

/** One environment row (shown as "Live" or "Testing" — `environment.name` stays
 * `prod`/`dev` underneath): pick a connected AWS account and a region it
 * covers, then assign it. */
export function EnvironmentAssignment({
  workspaceId,
  projectId,
  environment,
  connections,
}: EnvironmentAssignmentProps) {
  const queryClient = useQueryClient();
  const [selectedConnectionId, setSelectedConnectionId] = useState<string | null>(
    environment.awsConnectionId ?? null,
  );
  const [selectedRegion, setSelectedRegion] = useState<string | null>(environment.region ?? null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedConnection = connections.find((c) => c.id === selectedConnectionId);
  const connectionOptions: SelectProps.Option[] = connections.map((connection) => ({
    value: connection.id,
    label: connection.displayName,
  }));
  const regionOptions: SelectProps.Option[] = (selectedConnection?.allowedRegions ?? []).map(
    (region) => ({ value: region, label: region }),
  );

  async function handleAssign(): Promise<void> {
    setError(null);
    if (!selectedConnectionId || !selectedRegion) {
      setError("Choose both an AWS account and a region.");
      return;
    }
    setSubmitting(true);
    try {
      await identityClient.assignEnvironmentAccount(workspaceId, projectId, environment.name, {
        awsConnectionId: selectedConnectionId,
        region: selectedRegion,
      });
      await queryClient.invalidateQueries({ queryKey: ["project", workspaceId, projectId] });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not assign this environment.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <SpaceBetween size="s">
      <Box fontWeight="bold">
        {environment.name === "dev" ? "Testing" : "Live"}
        {" — "}
        <StatusIndicator type={environment.status === "configured" ? "success" : "pending"}>
          {environment.status === "configured" ? "Configured" : "Unconfigured"}
        </StatusIndicator>
      </Box>
      {error && <Alert type="error">{error}</Alert>}
      <SpaceBetween direction="horizontal" size="s">
        <Select
          onChange={(event) => {
            setSelectedConnectionId(event.detail.selectedOption.value ?? null);
            setSelectedRegion(null);
          }}
          options={connectionOptions}
          placeholder="AWS account"
          selectedOption={connectionOptions.find((o) => o.value === selectedConnectionId) ?? null}
        />
        <Select
          disabled={!selectedConnectionId}
          onChange={(event) => setSelectedRegion(event.detail.selectedOption.value ?? null)}
          options={regionOptions}
          placeholder="Region"
          selectedOption={regionOptions.find((o) => o.value === selectedRegion) ?? null}
        />
        <Button loading={submitting} onClick={() => void handleAssign()}>
          Assign
        </Button>
        {environment.status === "configured" && (
          <Link
            params={{ workspaceId, projectId, environmentName: environment.name }}
            to="/workspaces/$workspaceId/$projectId/$environmentName/architecture"
          >
            <Button>View architecture</Button>
          </Link>
        )}
      </SpaceBetween>
    </SpaceBetween>
  );
}
