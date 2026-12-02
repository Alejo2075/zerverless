import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import Container from "@cloudscape-design/components/container";
import Form from "@cloudscape-design/components/form";
import FormField from "@cloudscape-design/components/form-field";
import Header from "@cloudscape-design/components/header";
import Input from "@cloudscape-design/components/input";
import Multiselect from "@cloudscape-design/components/multiselect";
import type { MultiselectProps } from "@cloudscape-design/components/multiselect";
import SpaceBetween from "@cloudscape-design/components/space-between";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import type { AwsConnectionSetupResponse } from "@zerverless/contracts";
import { ApiError } from "@zerverless/sdk";
import { useState } from "react";

import { ConnectionSetup } from "../../../../../components/connection-setup";
import { connectionsClient } from "../../../../../lib/sdk";

export const Route = createFileRoute("/_authenticated/workspaces/$workspaceId/connections/new")({
  component: () => {
    const { workspaceId } = Route.useParams();
    return <NewConnection workspaceId={workspaceId} />;
  },
});

/** A short, common starting list — not exhaustive (docs/product.md places no
 * limit on region), so the field also accepts free text via Multiselect's
 * built-in filtering-as-you-type. */
const REGION_OPTIONS: MultiselectProps.Option[] = [
  { value: "us-east-1", label: "us-east-1 (N. Virginia)" },
  { value: "us-west-2", label: "us-west-2 (Oregon)" },
  { value: "eu-west-1", label: "eu-west-1 (Ireland)" },
  { value: "eu-central-1", label: "eu-central-1 (Frankfurt)" },
  { value: "ap-southeast-1", label: "ap-southeast-1 (Singapore)" },
  { value: "ap-northeast-1", label: "ap-northeast-1 (Tokyo)" },
];

export function NewConnection({ workspaceId }: { workspaceId: string }) {
  const navigate = useNavigate();
  const [displayName, setDisplayName] = useState("");
  const [awsAccountId, setAwsAccountId] = useState("");
  // Pre-select a sensible default so a beginner isn't blocked on a decision
  // they may not understand yet — the constraint text below says it's changeable.
  const [selectedRegions, setSelectedRegions] = useState<MultiselectProps.Option[]>([
    REGION_OPTIONS[0]!,
  ]);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [setup, setSetup] = useState<AwsConnectionSetupResponse | null>(null);

  async function handleSubmit(): Promise<void> {
    setSubmitError(null);
    if (!displayName.trim()) {
      setSubmitError("Give this connection a name.");
      return;
    }
    if (!/^\d{12}$/.test(awsAccountId)) {
      setSubmitError("Enter a 12-digit AWS account id.");
      return;
    }
    if (selectedRegions.length === 0) {
      setSubmitError("Select at least one region.");
      return;
    }

    setSubmitting(true);
    try {
      const result = await connectionsClient.createAwsConnection(workspaceId, {
        displayName,
        awsAccountId,
        allowedRegions: selectedRegions.map((region) => region.value as string),
        enableCostExplorer: false,
      });
      setSetup(result);
    } catch (error) {
      setSubmitError(
        error instanceof ApiError ? error.message : "Could not create the connection.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  if (setup) {
    return (
      <Box margin={{ vertical: "l" }} padding={{ horizontal: "l" }}>
        <SpaceBetween size="l">
          <Header variant="h1">{setup.connection.displayName}</Header>
          <ConnectionSetup
            onValidated={() =>
              void navigate({
                to: "/workspaces/$workspaceId/connections/$connectionId",
                params: { workspaceId, connectionId: setup.connection.id },
              })
            }
            setup={setup}
            workspaceId={workspaceId}
          />
        </SpaceBetween>
      </Box>
    );
  }

  return (
    <Box margin={{ vertical: "l" }} padding={{ horizontal: "l" }}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void handleSubmit();
        }}
      >
        <Form
          actions={
            <Button loading={submitting} variant="primary">
              Continue
            </Button>
          }
          errorText={submitError}
          header={<Header variant="h1">Connect an AWS account</Header>}
        >
          <Container>
            <SpaceBetween size="l">
              <FormField label="Name">
                <Input
                  onChange={(event) => setDisplayName(event.detail.value)}
                  placeholder="Production"
                  value={displayName}
                />
              </FormField>
              <FormField
                constraintText="You'll find this in the top-right corner of the AWS Console, or ask whoever manages your AWS account."
                label="AWS account ID"
              >
                <Input
                  onChange={(event) => setAwsAccountId(event.detail.value)}
                  placeholder="123456789012"
                  value={awsAccountId}
                />
              </FormField>
              <FormField
                constraintText="We've picked one to get you started — you can change or add more later."
                label="Region"
              >
                <Multiselect
                  filteringType="auto"
                  onChange={(event) => setSelectedRegions([...event.detail.selectedOptions])}
                  options={REGION_OPTIONS}
                  placeholder="Choose regions"
                  selectedOptions={selectedRegions}
                />
              </FormField>
            </SpaceBetween>
          </Container>
        </Form>
      </form>
    </Box>
  );
}
