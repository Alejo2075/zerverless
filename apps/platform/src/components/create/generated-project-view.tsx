import Alert from "@cloudscape-design/components/alert";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import Container from "@cloudscape-design/components/container";
import Header from "@cloudscape-design/components/header";
import SpaceBetween from "@cloudscape-design/components/space-between";
import StatusIndicator from "@cloudscape-design/components/status-indicator";
import TreeView from "@cloudscape-design/components/tree-view";
import { Link } from "@tanstack/react-router";
import type { GeneratedProjectResponse } from "@zerverless/contracts";
import { ApiError } from "@zerverless/sdk";
import { useEffect, useMemo, useState } from "react";

import { deploymentClient, generationClient } from "../../lib/sdk";

interface FileTreeNode {
  path: string;
  name: string;
  children?: FileTreeNode[];
}

/** Turns a flat manifest of paths into a nested folder/file tree for `TreeView`. */
function buildFileTree(paths: string[]): FileTreeNode[] {
  const root: FileTreeNode[] = [];
  for (const path of paths) {
    const segments = path.split("/");
    let level = root;
    let accumulated = "";
    segments.forEach((segment, index) => {
      accumulated = accumulated ? `${accumulated}/${segment}` : segment;
      let node = level.find((n) => n.name === segment);
      if (!node) {
        node = { path: accumulated, name: segment };
        if (index < segments.length - 1) node.children = [];
        level.push(node);
      }
      if (node.children) level = node.children;
    });
  }
  return root;
}

function FilePreview({
  workspaceId,
  generatedProjectId,
  path,
}: {
  workspaceId: string;
  generatedProjectId: string;
  path: string;
}) {
  const [content, setContent] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setContent(null);
    setError(null);
    generationClient
      .getGeneratedFile(workspaceId, generatedProjectId, path)
      .then((result) => fetch(result.downloadUrl))
      .then((response) => response.text())
      .then((text) => {
        if (!cancelled) setContent(text);
      })
      .catch(() => {
        if (!cancelled) setError("Couldn't load this file.");
      });
    return () => {
      cancelled = true;
    };
  }, [workspaceId, generatedProjectId, path]);

  return (
    <Container header={<Header variant="h3">{path}</Header>}>
      {error ? (
        <Box color="text-status-error">{error}</Box>
      ) : content === null ? (
        <Box color="text-body-secondary">Loading…</Box>
      ) : (
        <Box fontSize="body-s" variant="code">
          <pre style={{ whiteSpace: "pre-wrap", margin: 0 }}>{content}</pre>
        </Box>
      )}
    </Container>
  );
}

/**
 * Deploy no longer happens from this panel directly (ADR 027) — every
 * account change, Create included, goes through the Change Plan lifecycle
 * in services/deployment. Clicking "Deploy" here creates a Change Plan and
 * sends the user to its review screen; approval and the actual CodeBuild
 * run happen there, not here.
 */
function DeployPanel({
  workspaceId,
  projectId,
  environmentName,
  generatedProjectId,
  deployable,
}: {
  workspaceId: string;
  projectId: string;
  environmentName: string;
  generatedProjectId: string;
  deployable: boolean;
}) {
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  const [changePlanId, setChangePlanId] = useState<string | null>(null);

  async function handleDeploy(): Promise<void> {
    setStartError(null);
    setStarting(true);
    try {
      const changePlan = await deploymentClient.startChangePlanFromGeneratedProject(
        workspaceId,
        generatedProjectId,
      );
      setChangePlanId(changePlan.id);
    } catch (error) {
      setStartError(error instanceof ApiError ? error.message : "Could not start the Change Plan.");
    } finally {
      setStarting(false);
    }
  }

  return (
    <Container header={<Header variant="h2">Deploy</Header>}>
      <SpaceBetween size="m">
        {!deployable && (
          <Alert type="info">
            Connect an AWS account with deploy access to this environment before deploying.
          </Alert>
        )}
        {startError && <Alert type="error">{startError}</Alert>}
        {!changePlanId ? (
          <Button disabled={!deployable} loading={starting} onClick={() => void handleDeploy()} variant="primary">
            Deploy
          </Button>
        ) : (
          <SpaceBetween size="s">
            <StatusIndicator type="in-progress">Change Plan created — validating</StatusIndicator>
            <Link
              params={{ workspaceId, projectId, environmentName, changePlanId }}
              to="/workspaces/$workspaceId/$projectId/$environmentName/change-plans/$changePlanId"
            >
              Review the Change Plan
            </Link>
          </SpaceBetween>
        )}
      </SpaceBetween>
    </Container>
  );
}

export function GeneratedProjectView({
  workspaceId,
  projectId,
  environmentName,
  generatedProject,
  deployable,
}: {
  workspaceId: string;
  projectId: string;
  environmentName: string;
  generatedProject: GeneratedProjectResponse;
  deployable: boolean;
}) {
  const [selectedPath, setSelectedPath] = useState<string | null>(
    generatedProject.files[0]?.path ?? null,
  );
  const tree = useMemo(() => buildFileTree(generatedProject.files.map((f) => f.path)), [generatedProject.files]);

  async function handleDownload(): Promise<void> {
    const result = await generationClient.downloadGeneratedProject(workspaceId, generatedProject.id);
    window.open(result.downloadUrl, "_blank", "noopener,noreferrer");
  }

  const { validation } = generatedProject;

  return (
    <SpaceBetween size="l">
      <Container header={<Header variant="h2">Validation</Header>}>
        <SpaceBetween size="s">
          <SpaceBetween direction="horizontal" size="l">
            <StatusIndicator type={validation.typeCheckPassed ? "success" : "error"}>
              Type check {validation.typeCheckPassed ? "passed" : "failed"}
            </StatusIndicator>
            <StatusIndicator type={validation.cdkSynthPassed ? "success" : "error"}>
              CDK synth {validation.cdkSynthPassed ? "passed" : "failed"}
            </StatusIndicator>
            <StatusIndicator type={validation.testsPassed ? "success" : "error"}>
              Tests {validation.testsPassed ? "passed" : "failed"}
            </StatusIndicator>
          </SpaceBetween>
          {validation.messages.length > 0 && (
            <Box color="text-body-secondary" fontSize="body-s">
              {validation.messages.map((message, index) => (
                <Box key={index}>
                  {/* messages have no stable identity of their own — index key is fine, this list never reorders */}
                  <pre style={{ whiteSpace: "pre-wrap", margin: 0 }}>{message}</pre>
                </Box>
              ))}
            </Box>
          )}
        </SpaceBetween>
      </Container>

      <Container
        header={
          <Header actions={<Button onClick={() => void handleDownload()}>Download project</Button>} variant="h2">
            Your project
          </Header>
        }
      >
        <SpaceBetween direction="horizontal" size="l">
          <Box>
            <TreeView<FileTreeNode>
              ariaLabel="Generated project files"
              getItemChildren={(item) => item.children}
              getItemId={(item) => item.path}
              items={tree}
              renderItem={(item) =>
                item.children
                  ? { content: <Box fontWeight="bold">{item.name}</Box> }
                  : {
                      content: (
                        <Button
                          onClick={() => setSelectedPath(item.path)}
                          variant={item.path === selectedPath ? "primary" : "inline-link"}
                        >
                          {item.name}
                        </Button>
                      ),
                    }
              }
            />
          </Box>
          {selectedPath && (
            <Box>
              <FilePreview
                generatedProjectId={generatedProject.id}
                path={selectedPath}
                workspaceId={workspaceId}
              />
            </Box>
          )}
        </SpaceBetween>
      </Container>

      <DeployPanel
        deployable={deployable}
        environmentName={environmentName}
        generatedProjectId={generatedProject.id}
        projectId={projectId}
        workspaceId={workspaceId}
      />
    </SpaceBetween>
  );
}
