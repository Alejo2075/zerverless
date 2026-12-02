import Alert from "@cloudscape-design/components/alert";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import Container from "@cloudscape-design/components/container";
import Header from "@cloudscape-design/components/header";
import LiveRegion from "@cloudscape-design/components/live-region";
import PromptInput from "@cloudscape-design/components/prompt-input";
import SpaceBetween from "@cloudscape-design/components/space-between";
import Spinner from "@cloudscape-design/components/spinner";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, notFound } from "@tanstack/react-router";
import type { ApplicationSpecResource, GenerationSessionResponse } from "@zerverless/contracts";
import { ApiError } from "@zerverless/sdk";
import { useState } from "react";

import { GeneratedProjectView } from "../../../../../../components/create/generated-project-view";
import {
  connectionsQueryOptions,
  generatedProjectQueryOptions,
  generationSessionQueryOptions,
  projectQueryOptions,
} from "../../../../../../lib/queries";
import { generationClient } from "../../../../../../lib/sdk";

export const Route = createFileRoute(
  "/_authenticated/workspaces/$workspaceId/$projectId/$environmentName/create",
)({
  beforeLoad: ({ params }) => {
    if (params.environmentName !== "dev" && params.environmentName !== "prod") {
      notFound({ throw: true });
    }
  },
  component: () => {
    const { workspaceId, projectId, environmentName } = Route.useParams();
    return (
      <CreatePage
        environmentName={environmentName as "dev" | "prod"}
        projectId={projectId}
        workspaceId={workspaceId}
      />
    );
  },
});

const SERVICE_LABEL: Record<ApplicationSpecResource["service"], string> = {
  lambda: "Lambda",
  "api-gateway": "API Gateway",
  dynamodb: "DynamoDB",
  sqs: "SQS",
  eventbridge: "EventBridge",
  cloudwatch: "CloudWatch",
  "step-functions": "Step Functions",
  sns: "SNS",
  s3: "S3",
  cognito: "Cognito",
};

interface CreatePageProps {
  workspaceId: string;
  projectId: string;
  environmentName: "dev" | "prod";
}

/** Exported (not just used via Route.options.component) so it's directly testable without a full router harness. */
export function CreatePage({ workspaceId, projectId, environmentName }: CreatePageProps) {
  const queryClient = useQueryClient();
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [generateError, setGenerateError] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);

  const sessionQuery = useQuery({
    ...generationSessionQueryOptions(workspaceId, sessionId ?? ""),
    enabled: Boolean(sessionId),
    refetchInterval: (query) => (query.state.data?.status === "generating" ? 3000 : false),
  });
  const session: GenerationSessionResponse | undefined = sessionQuery.data;

  function setSessionData(id: string, updated: GenerationSessionResponse): void {
    queryClient.setQueryData(generationSessionQueryOptions(workspaceId, id).queryKey, updated);
  }

  const generatedProjectQuery = useQuery({
    ...generatedProjectQueryOptions(workspaceId, session?.generatedProjectId ?? ""),
    enabled: Boolean(session?.generatedProjectId) && session?.status !== "chatting",
  });

  const { data: project } = useQuery(projectQueryOptions(workspaceId, projectId));
  const { data: connectionsData } = useQuery(connectionsQueryOptions(workspaceId));
  const environment = project?.environments.find((e) => e.name === environmentName);
  const connection = connectionsData?.connections.find((c) => c.id === environment?.awsConnectionId);
  const deployable = Boolean(connection && connection.status === "connected" && connection.deploymentRoleArn);

  async function handleSend(): Promise<void> {
    const content = draft.trim();
    if (!content) return;
    setChatError(null);
    setSending(true);
    try {
      let currentSessionId = sessionId;
      if (!currentSessionId) {
        const newSession = await generationClient.startGenerationSession(workspaceId, {
          projectId,
          environmentName,
        });
        currentSessionId = newSession.id;
        setSessionId(newSession.id);
        setSessionData(newSession.id, newSession);
      }
      setDraft("");
      const updated = await generationClient.sendGenerationMessage(workspaceId, currentSessionId, {
        content,
      });
      setSessionData(currentSessionId, updated);
    } catch (error) {
      setChatError(error instanceof ApiError ? error.message : "Something went wrong. Please try again.");
    } finally {
      setSending(false);
    }
  }

  async function handleGenerate(): Promise<void> {
    if (!sessionId || !session) return;
    setGenerateError(null);
    setGenerating(true);
    try {
      const generatedProject = await generationClient.startGeneration(workspaceId, sessionId);
      setSessionData(sessionId, {
        ...session,
        status: "generating",
        generatedProjectId: generatedProject.id,
      });
    } catch (error) {
      setGenerateError(error instanceof ApiError ? error.message : "Could not start generation.");
    } finally {
      setGenerating(false);
    }
  }

  const spec = session?.currentSpec;
  const lastAssistantMessage = [...(session?.messages ?? [])].reverse().find((m) => m.role === "assistant");

  return (
    <Box margin={{ vertical: "l" }} padding={{ horizontal: "l" }}>
      <SpaceBetween size="l">
        <Header
          description="Describe what you want to build, and Zerverless will design it with you."
          variant="h1"
        >
          Create
        </Header>

        {(!session || session.status === "chatting" || session.status === "spec-ready") && (
          <Box>
            <Container header={<Header variant="h2">Chat</Header>}>
              <SpaceBetween size="m">
                {(session?.messages.length ?? 0) === 0 && (
                  <Box color="text-body-secondary">
                    Tell Zerverless what you want to build — for example, "an API that stores orders in a
                    table."
                  </Box>
                )}
                <SpaceBetween size="s">
                  {session?.messages.map((message) => (
                    <Box key={message.id}>
                      <Box fontWeight="bold">{message.role === "user" ? "You" : "Zerverless"}</Box>
                      <Box>{message.content}</Box>
                    </Box>
                  ))}
                </SpaceBetween>
                {sending && (
                  <Box>
                    <Spinner size="normal" /> Thinking…
                  </Box>
                )}
                {chatError && <Alert type="error">{chatError}</Alert>}

                {/* Fixed at the bottom of the thread, right above the input — updates in
                    place as the design evolves, rather than a separate side panel. Only
                    appears once the assistant has actually started proposing something. */}
                {spec && (
                  <Container
                    header={
                      <Header
                        actions={
                          <Button
                            disabled={!spec.ready}
                            loading={generating}
                            onClick={() => void handleGenerate()}
                            variant="primary"
                          >
                            Create everything
                          </Button>
                        }
                        variant="h3"
                      >
                        Architecture so far
                      </Header>
                    }
                  >
                    {generateError && <Alert type="error">{generateError}</Alert>}
                    <SpaceBetween size="m">
                      <Box>{spec.summary}</Box>
                      {spec.features.length > 0 && (
                        <Box>
                          <Box fontWeight="bold">Features</Box>
                          <SpaceBetween size="xxs">
                            {spec.features.map((feature) => (
                              <Box key={feature.name}>
                                <strong>{feature.name}</strong> — {feature.description}
                              </Box>
                            ))}
                          </SpaceBetween>
                        </Box>
                      )}
                      {spec.resources.length > 0 && (
                        <Box>
                          <Box fontWeight="bold">Resources</Box>
                          <SpaceBetween size="xxs">
                            {spec.resources.map((resource) => (
                              <Box key={resource.logicalName}>
                                {resource.logicalName} ({SERVICE_LABEL[resource.service]}) —{" "}
                                {resource.purpose}
                              </Box>
                            ))}
                          </SpaceBetween>
                        </Box>
                      )}
                      <Box color="text-body-secondary" fontSize="body-s">
                        Estimated AWS cost: {spec.estimatedAwsCostImpact || "—"}
                        <br />
                        Estimated usage: {spec.estimatedUsage || "—"}
                      </Box>
                      {spec.openQuestions.length > 0 && (
                        <Box>
                          <Box fontWeight="bold">Still need to know</Box>
                          <SpaceBetween size="xxs">
                            {spec.openQuestions.map((question) => (
                              <Box key={question}>{question}</Box>
                            ))}
                          </SpaceBetween>
                        </Box>
                      )}
                    </SpaceBetween>
                  </Container>
                )}

                <PromptInput
                  actionButtonAriaLabel="Send"
                  actionButtonIconName="send"
                  disableActionButton={sending || !draft.trim()}
                  onAction={() => void handleSend()}
                  onChange={(event) => setDraft(event.detail.value)}
                  placeholder="Describe what you want to build…"
                  value={draft}
                />
                <LiveRegion hidden>{lastAssistantMessage?.content}</LiveRegion>
              </SpaceBetween>
            </Container>
          </Box>
        )}

        {session?.status === "generating" && (
          <Container>
            <Box padding="l" textAlign="center">
              <SpaceBetween alignItems="center" size="s">
                <Spinner size="large" />
                <Box color="text-body-secondary">
                  Writing your project's files, then validating that it actually installs, typechecks, and
                  synthesizes — this can take a few minutes.
                </Box>
              </SpaceBetween>
            </Box>
          </Container>
        )}

        {session?.status === "generated" && generatedProjectQuery.data && (
          <GeneratedProjectView
            deployable={deployable}
            environmentName={environmentName}
            generatedProject={generatedProjectQuery.data}
            projectId={projectId}
            workspaceId={workspaceId}
          />
        )}

        {session?.status === "generation-failed" && (
          <Alert type="error">
            <SpaceBetween size="s">
              <Box>Something went wrong generating this project.</Box>
              {generatedProjectQuery.data?.error && (
                <Box fontSize="body-s">{generatedProjectQuery.data.error.message}</Box>
              )}
              {generatedProjectQuery.data?.validation.messages.map((message, index) => (
                <Box key={index} fontSize="body-s">
                  <pre style={{ whiteSpace: "pre-wrap", margin: 0 }}>{message}</pre>
                </Box>
              ))}
              <Button onClick={() => void handleGenerate()} variant="inline-link">
                Try again
              </Button>
            </SpaceBetween>
          </Alert>
        )}
      </SpaceBetween>
    </Box>
  );
}
