import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import Container from "@cloudscape-design/components/container";
import Form from "@cloudscape-design/components/form";
import FormField from "@cloudscape-design/components/form-field";
import Header from "@cloudscape-design/components/header";
import Input from "@cloudscape-design/components/input";
import SpaceBetween from "@cloudscape-design/components/space-between";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { ApiError } from "@zerverless/sdk";
import { projectNameSchema } from "@zerverless/validation";
import { type FormEvent, useState } from "react";

import { identityClient } from "../../../../../lib/sdk";

export const Route = createFileRoute("/_authenticated/workspaces/$workspaceId/projects/new")({
  component: () => {
    const { workspaceId } = Route.useParams();
    return <CreateProject workspaceId={workspaceId} />;
  },
});

const PERMISSION_ERROR_CODES = new Set(["INSUFFICIENT_ROLE", "NOT_A_MEMBER"]);

interface CreateProjectProps {
  workspaceId: string;
}

/** Takes workspaceId as a prop rather than reading Route.useParams() itself
 * so this stays directly testable without a full router harness. */
export function CreateProject({ workspaceId }: CreateProjectProps) {
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [nameError, setNameError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  function validate(currentName: string): boolean {
    const result = projectNameSchema.safeParse(currentName);
    if (!result.success) {
      setNameError(result.error.issues[0]?.message ?? "Enter a project name.");
      return false;
    }
    setNameError(null);
    return true;
  }

  async function handleSubmit(event: FormEvent): Promise<void> {
    event.preventDefault();
    setSubmitError(null);
    if (!validate(name)) return;

    setSubmitting(true);
    try {
      const project = await identityClient.createProject(workspaceId, { name });
      await navigate({
        to: "/workspaces/$workspaceId/$projectId",
        params: { workspaceId, projectId: project.id },
        state: { projectCreated: true },
      });
    } catch (error) {
      if (error instanceof ApiError && PERMISSION_ERROR_CODES.has(error.code)) {
        setSubmitError("You don't have permission to create a project in this workspace.");
      } else if (error instanceof ApiError) {
        setSubmitError(error.message);
      } else {
        setSubmitError("Something went wrong creating your project. Please try again.");
      }
      setSubmitting(false);
    }
  }

  return (
    <Box margin={{ vertical: "l" }} padding={{ horizontal: "l" }}>
      <form onSubmit={(event) => void handleSubmit(event)}>
        <Form
          actions={
            <Button loading={submitting} variant="primary">
              Create project
            </Button>
          }
          errorText={submitError}
          header={<Header variant="h1">Create a project</Header>}
        >
          <Container>
            <SpaceBetween size="l">
              <FormField
                constraintText="1-60 characters."
                errorText={nameError}
                label="Project name"
              >
                <Input
                  onChange={(event) => {
                    setName(event.detail.value);
                    if (nameError) validate(event.detail.value);
                  }}
                  placeholder="My application"
                  value={name}
                />
              </FormField>
            </SpaceBetween>
          </Container>
        </Form>
      </form>
    </Box>
  );
}
