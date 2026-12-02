import Alert from "@cloudscape-design/components/alert";
import Badge from "@cloudscape-design/components/badge";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import Container from "@cloudscape-design/components/container";
import Header from "@cloudscape-design/components/header";
import KeyValuePairs from "@cloudscape-design/components/key-value-pairs";
import SpaceBetween from "@cloudscape-design/components/space-between";
import StatusIndicator from "@cloudscape-design/components/status-indicator";
import Table from "@cloudscape-design/components/table";
import Tabs from "@cloudscape-design/components/tabs";
import TreeView from "@cloudscape-design/components/tree-view";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import type {
  DriftFindingResponse,
  ResourceRelationshipResponse,
  WorkloadResourceResponse,
} from "@zerverless/contracts";
import { ApiError } from "@zerverless/sdk";
import { useMemo, useState } from "react";

import {
  discoveryQueryOptions,
  driftFindingsQueryOptions,
  workloadModelQueryOptions,
} from "../../../../../../lib/queries";
import { discoveryClient } from "../../../../../../lib/sdk";

export const Route = createFileRoute(
  "/_authenticated/workspaces/$workspaceId/$projectId/$environmentName/architecture",
)({
  beforeLoad: ({ params }) => {
    if (params.environmentName !== "dev" && params.environmentName !== "prod") {
      notFound({ throw: true });
    }
  },
  component: () => {
    const { workspaceId, projectId, environmentName } = Route.useParams();
    return (
      <ArchitecturePage
        environmentName={environmentName as "dev" | "prod"}
        projectId={projectId}
        workspaceId={workspaceId}
      />
    );
  },
});

const SERVICE_LABEL: Record<WorkloadResourceResponse["service"], string> = {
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

// "dev"/"prod" are the internal environment names — every other surface
// (sidebar, breadcrumb, EnvironmentAssignment) shows "Testing"/"Live" to the
// user; the raw internal value must never reach this table either.
const ENVIRONMENT_LABEL: Record<string, string> = { dev: "Testing", prod: "Live" };

interface ArchitecturePageProps {
  workspaceId: string;
  projectId: string;
  environmentName: "dev" | "prod";
}

function ArchitecturePage({ workspaceId, projectId, environmentName }: ArchitecturePageProps) {
  const queryClient = useQueryClient();
  const [runningDiscoveryId, setRunningDiscoveryId] = useState<string | null>(null);
  const [startError, setStartError] = useState<string | null>(null);

  const modelQuery = useQuery(workloadModelQueryOptions(workspaceId, projectId, environmentName));
  const driftQuery = useQuery(driftFindingsQueryOptions(workspaceId, projectId, environmentName));
  const runningDiscoveryQuery = useQuery({
    ...discoveryQueryOptions(workspaceId, runningDiscoveryId ?? ""),
    enabled: Boolean(runningDiscoveryId),
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      return status === "completed" || status === "failed" ? false : 2000;
    },
  });

  const discoveryInFlight =
    Boolean(runningDiscoveryId) &&
    runningDiscoveryQuery.data?.status !== "completed" &&
    runningDiscoveryQuery.data?.status !== "failed";

  if (
    runningDiscoveryQuery.data?.status === "completed" ||
    runningDiscoveryQuery.data?.status === "failed"
  ) {
    // Discovery just finished — refresh the model/drift views once, then stop tracking this run.
    if (runningDiscoveryId) {
      void queryClient.invalidateQueries({
        queryKey: ["workload-model", workspaceId, projectId, environmentName],
      });
      void queryClient.invalidateQueries({
        queryKey: ["drift-findings", workspaceId, projectId, environmentName],
      });
      setRunningDiscoveryId(null);
    }
  }

  async function handleDiscoverNow(): Promise<void> {
    setStartError(null);
    try {
      const { discovery } = await discoveryClient.startDiscovery(workspaceId, {
        projectId,
        environmentName,
      });
      setRunningDiscoveryId(discovery.id);
    } catch (err) {
      setStartError(err instanceof ApiError ? err.message : "Could not start discovery.");
    }
  }

  return (
    <Box margin={{ vertical: "l" }} padding={{ horizontal: "l" }}>
      <SpaceBetween size="l">
        <Header
          actions={
            <Button
              loading={discoveryInFlight}
              onClick={() => void handleDiscoverNow()}
              variant="primary"
            >
              Discover now
            </Button>
          }
          description="A scan of what's actually running in your connected AWS account — usually takes under a minute."
          variant="h1"
        >
          Architecture
        </Header>

        {startError && <Alert type="error">{startError}</Alert>}
        {discoveryInFlight && (
          <Alert type="info">
            Discovery in progress — {runningDiscoveryQuery.data?.status ?? "starting"}…
          </Alert>
        )}
        {runningDiscoveryQuery.data?.status === "failed" && (
          <Alert type="error">
            {runningDiscoveryQuery.data.error?.message ?? "The last discovery run failed."}
          </Alert>
        )}

        {modelQuery.isError ? (
          <Container>
            <Box padding="l" textAlign="center">
              <SpaceBetween alignItems="center" size="s">
                <Box color="text-body-secondary">
                  Nothing found yet — scan your AWS account to see what's running.
                </Box>
                <Button loading={discoveryInFlight} onClick={() => void handleDiscoverNow()}>
                  Discover now
                </Button>
                <Box color="text-body-secondary" fontSize="body-s">
                  Nothing deployed here yet?{" "}
                  <Link
                    params={{ workspaceId, projectId, environmentName }}
                    to="/workspaces/$workspaceId/$projectId/$environmentName/create"
                  >
                    Use Create to build something new
                  </Link>
                  .
                </Box>
              </SpaceBetween>
            </Box>
          </Container>
        ) : (
          <WorkloadModelView
            driftFindings={driftQuery.data?.findings ?? []}
            relationships={modelQuery.data?.relationships ?? []}
            resources={modelQuery.data?.resources ?? []}
          />
        )}
      </SpaceBetween>
    </Box>
  );
}

interface WorkloadModelViewProps {
  resources: WorkloadResourceResponse[];
  relationships: ResourceRelationshipResponse[];
  driftFindings: DriftFindingResponse[];
}

interface StackGroup {
  stackName: string;
  resources: WorkloadResourceResponse[];
}
interface AppGroup {
  id: string;
  stacks: StackGroup[];
}

const UNSTACKED = "Ungrouped";

/**
 * An "app" is every resource sharing the same `appName` — derived from a
 * `Project`-like resource tag (ADR 020), not from the relationship graph.
 * Relationship connectivity answers "what talks to what," not "what is one
 * product": real parts of the same product routinely show zero discovered
 * relationship between them (a Lambda's IAM-granted access to a DynamoDB
 * table isn't inferred by any collector), while two genuinely unrelated
 * products can still end up sharing infrastructure. Tags are what the
 * deploying team itself used to say "this belongs to X," which is the
 * actual question "workload" is asking. CloudFormation stack remains a
 * secondary, within-app organizational level — one product is normally
 * several stacks (foundation, data, each service, ...).
 */
function groupIntoWorkloads(
  resources: WorkloadResourceResponse[],
): { apps: AppGroup[]; untagged: WorkloadResourceResponse[] } {
  const tagged = resources.filter((r) => r.appName);
  const untagged = resources.filter((r) => !r.appName);

  const byApp = new Map<string, Map<string, WorkloadResourceResponse[]>>();
  for (const resource of tagged) {
    const appName = resource.appName!;
    const stacksInApp = byApp.get(appName) ?? new Map<string, WorkloadResourceResponse[]>();
    const stackKey = resource.stackName ?? UNSTACKED;
    const list = stacksInApp.get(stackKey) ?? [];
    list.push(resource);
    stacksInApp.set(stackKey, list);
    byApp.set(appName, stacksInApp);
  }

  const apps: AppGroup[] = [...byApp.entries()]
    .map(([appName, stacksInApp]) => ({
      id: appName,
      stacks: [...stacksInApp.entries()]
        .map(([stackName, res]) => ({ stackName, resources: res }))
        .sort((a, b) => b.resources.length - a.resources.length),
    }))
    .sort(
      (a, b) =>
        b.stacks.reduce((sum, s) => sum + s.resources.length, 0) -
        a.stacks.reduce((sum, s) => sum + s.resources.length, 0),
    );

  return { apps, untagged };
}

function WorkloadModelView({ resources, relationships, driftFindings }: WorkloadModelViewProps) {
  const [selectedResourceId, setSelectedResourceId] = useState<string | null>(null);
  const associated = resources.filter((r) => r.associationStatus === "associated");
  const unassociated = resources.filter((r) => r.associationStatus === "unassociated");
  const selectedResource = resources.find((r) => r.id === selectedResourceId) ?? null;
  const { apps, untagged } = useMemo(() => groupIntoWorkloads(associated), [associated]);

  const detail = selectedResource && (
    <ResourceDetail relationships={relationships} resource={selectedResource} resources={resources} />
  );

  return (
    <Tabs
      tabs={[
        {
          id: "workloads",
          label: `By workload (${apps.length})`,
          content: (
            <SpaceBetween size="l">
              <WorkloadTree
                apps={apps}
                onSelect={setSelectedResourceId}
                selectedResourceId={selectedResourceId}
                untagged={untagged}
              />
              {detail}
            </SpaceBetween>
          ),
        },
        {
          id: "tree",
          label: "By type",
          content: (
            <SpaceBetween size="l">
              <ResourceTree
                onSelect={setSelectedResourceId}
                resources={associated}
                selectedResourceId={selectedResourceId}
              />
              {detail}
            </SpaceBetween>
          ),
        },
        {
          id: "table",
          label: `All resources (${resources.length})`,
          content: <ResourceTable onSelect={setSelectedResourceId} resources={resources} />,
        },
        {
          id: "unassociated",
          label: `Other resources (${unassociated.length})`,
          content: <ResourceTable onSelect={setSelectedResourceId} resources={unassociated} />,
        },
        {
          id: "drift",
          label: `Changes detected (${driftFindings.length})`,
          content: <DriftFindingsList findings={driftFindings} resources={resources} />,
        },
      ]}
    />
  );
}

interface AppTreeNode {
  kind: "app";
  id: string;
  label: string;
  stacks: StackGroup[];
}
interface StackTreeNode {
  kind: "stack";
  id: string;
  stackName: string;
  resources: WorkloadResourceResponse[];
}
type WorkloadTreeNode =
  | AppTreeNode
  | StackTreeNode
  | (WorkloadResourceResponse & { kind: "resource" });

function WorkloadTree({
  apps,
  untagged,
  selectedResourceId,
  onSelect,
}: {
  apps: AppGroup[];
  untagged: WorkloadResourceResponse[];
  selectedResourceId: string | null;
  onSelect: (id: string) => void;
}) {
  const items = useMemo<AppTreeNode[]>(() => {
    const appNodes = apps.map((app) => ({
      kind: "app" as const,
      id: app.id,
      label: app.id,
      stacks: app.stacks,
    }));
    if (untagged.length > 0) {
      appNodes.push({
        kind: "app",
        id: "app-untagged",
        label: "Not labeled",
        stacks: [{ stackName: UNSTACKED, resources: untagged }],
      });
    }
    return appNodes;
  }, [apps, untagged]);

  if (items.length === 0) {
    return (
      <Container>
        <Box color="text-body-secondary" padding="l" textAlign="center">
          Nothing here yet.
        </Box>
      </Container>
    );
  }

  const resourceCount = (node: AppTreeNode): number =>
    node.stacks.reduce((sum, s) => sum + s.resources.length, 0);

  return (
    <TreeView<WorkloadTreeNode>
      ariaLabel="Discovered resources grouped by app"
      getItemChildren={(item) => {
        if (item.kind === "app") {
          // Skip the stack level entirely when an app is exactly one stack —
          // nothing is gained by an extra nesting level around one name.
          if (item.stacks.length === 1) {
            return item.stacks[0]!.resources.map((r) => ({ ...r, kind: "resource" as const }));
          }
          return item.stacks.map((s) => ({
            kind: "stack" as const,
            id: `${item.id}::${s.stackName}`,
            stackName: s.stackName,
            resources: s.resources,
          }));
        }
        if (item.kind === "stack") return item.resources.map((r) => ({ ...r, kind: "resource" as const }));
        return undefined;
      }}
      getItemId={(item) => item.id}
      items={items}
      renderItem={(item) => {
        if (item.kind === "app") {
          return {
            content: (
              <SpaceBetween direction="horizontal" size="xs">
                <Box fontWeight="bold">{item.label}</Box>
                <Badge>{resourceCount(item)}</Badge>
              </SpaceBetween>
            ),
            secondaryContent: item.stacks.length > 1 ? `${item.stacks.length} stacks` : undefined,
          };
        }
        if (item.kind === "stack") {
          return {
            content: (
              <SpaceBetween direction="horizontal" size="xs">
                <Box>{item.stackName}</Box>
                <Badge>{item.resources.length}</Badge>
              </SpaceBetween>
            ),
          };
        }
        return {
          content: (
            <Button
              onClick={() => onSelect(item.id)}
              variant={item.id === selectedResourceId ? "primary" : "inline-link"}
            >
              {item.name}
            </Button>
          ),
          secondaryContent: SERVICE_LABEL[item.service],
        };
      }}
    />
  );
}

interface ServiceGroup {
  kind: "group";
  service: WorkloadResourceResponse["service"];
  resources: WorkloadResourceResponse[];
}
type TreeNode = ServiceGroup | (WorkloadResourceResponse & { kind: "resource" });

function ResourceTree({
  resources,
  selectedResourceId,
  onSelect,
}: {
  resources: WorkloadResourceResponse[];
  selectedResourceId: string | null;
  onSelect: (id: string) => void;
}) {
  const groups = useMemo<ServiceGroup[]>(() => {
    const byService = new Map<WorkloadResourceResponse["service"], WorkloadResourceResponse[]>();
    for (const resource of resources) {
      const list = byService.get(resource.service) ?? [];
      list.push(resource);
      byService.set(resource.service, list);
    }
    return [...byService.entries()].map(([service, items]) => ({
      kind: "group",
      service,
      resources: items,
    }));
  }, [resources]);

  if (resources.length === 0) {
    return (
      <Container>
        <Box color="text-body-secondary" padding="l" textAlign="center">
          Nothing here yet.
        </Box>
      </Container>
    );
  }

  return (
    <TreeView<TreeNode>
      ariaLabel="Discovered resources by type"
      getItemChildren={(item) => (item.kind === "group" ? item.resources.map(toResourceNode) : undefined)}
      getItemId={(item) => (item.kind === "group" ? `group-${item.service}` : item.id)}
      items={groups.map((g) => ({ ...g }))}
      renderItem={(item) => {
        if (item.kind === "group") {
          return {
            content: (
              <SpaceBetween direction="horizontal" size="xs">
                <Box fontWeight="bold">{SERVICE_LABEL[item.service]}</Box>
                <Badge>{item.resources.length}</Badge>
              </SpaceBetween>
            ),
          };
        }
        return {
          content: (
            <Button
              onClick={() => onSelect(item.id)}
              variant={item.id === selectedResourceId ? "primary" : "inline-link"}
            >
              {item.name}
            </Button>
          ),
          secondaryContent: item.type,
        };
      }}
    />
  );
}

function toResourceNode(resource: WorkloadResourceResponse): TreeNode {
  return { ...resource, kind: "resource" };
}

function ResourceTable({
  resources,
  onSelect,
}: {
  resources: WorkloadResourceResponse[];
  onSelect: (id: string) => void;
}) {
  return (
    <Table
      columnDefinitions={[
        {
          id: "name",
          header: "Name",
          cell: (item) => (
            <Button onClick={() => onSelect(item.id)} variant="inline-link">
              {item.name}
            </Button>
          ),
        },
        { id: "service", header: "Service", cell: (item) => SERVICE_LABEL[item.service] },
        { id: "type", header: "Type", cell: (item) => item.type },
        { id: "region", header: "Region", cell: (item) => item.region },
        {
          id: "association",
          header: "Association",
          cell: (item) =>
            item.associationStatus === "associated" ? (
              <StatusIndicator type="success">
                {item.projectId} /{" "}
                {(item.environmentName && ENVIRONMENT_LABEL[item.environmentName]) ?? item.environmentName}
              </StatusIndicator>
            ) : (
              <StatusIndicator type="warning">Other</StatusIndicator>
            ),
        },
      ]}
      empty={
        <Box color="text-body-secondary" padding="l" textAlign="center">
          Nothing here yet.
        </Box>
      }
      items={resources}
      variant="embedded"
    />
  );
}

const RELATIONSHIP_VERB: Record<ResourceRelationshipResponse["kind"], string> = {
  invokes: "invokes",
  triggers: "triggers",
  reads: "reads",
  writes: "writes to",
  "routes-to": "routes to",
};

function ResourceDetail({
  resource,
  resources,
  relationships,
}: {
  resource: WorkloadResourceResponse;
  resources: WorkloadResourceResponse[];
  relationships: ResourceRelationshipResponse[];
}) {
  const resourceById = useMemo(() => new Map(resources.map((r) => [r.id, r])), [resources]);
  const outgoing = relationships.filter((r) => r.fromResourceId === resource.id);
  const incoming = relationships.filter((r) => r.toResourceId === resource.id);
  const [showTechnicalDetails, setShowTechnicalDetails] = useState(false);

  return (
    <Container header={<Header variant="h3">{resource.name}</Header>}>
      <SpaceBetween size="m">
        <KeyValuePairs
          columns={2}
          items={[
            { label: "Type", value: resource.type },
            { label: "Service", value: SERVICE_LABEL[resource.service] },
            { label: "Region", value: resource.region },
          ]}
        />
        {showTechnicalDetails ? (
          <KeyValuePairs
            columns={2}
            items={[
              { label: "ARN", value: resource.arn },
              { label: "Account", value: resource.accountId },
              {
                label: "Configuration",
                value: (
                  <Box fontSize="body-s" variant="code">
                    {JSON.stringify(resource.configuration)}
                  </Box>
                ),
              },
            ]}
          />
        ) : (
          <Button onClick={() => setShowTechnicalDetails(true)} variant="inline-link">
            Show technical details
          </Button>
        )}
        {(outgoing.length > 0 || incoming.length > 0) && (
          <Box>
            <Box fontWeight="bold" padding={{ bottom: "xs" }}>
              Relationships
            </Box>
            <SpaceBetween size="xxs">
              {outgoing.map((rel, index) => (
                <Box key={`out-${index}`}>
                  {RELATIONSHIP_VERB[rel.kind]}{" "}
                  <Box display="inline" fontWeight="bold">
                    {resourceById.get(rel.toResourceId)?.name ?? rel.toResourceId}
                  </Box>
                </Box>
              ))}
              {incoming.map((rel, index) => (
                <Box key={`in-${index}`}>
                  {RELATIONSHIP_VERB[rel.kind]} by{" "}
                  <Box display="inline" fontWeight="bold">
                    {resourceById.get(rel.fromResourceId)?.name ?? rel.fromResourceId}
                  </Box>
                </Box>
              ))}
            </SpaceBetween>
          </Box>
        )}
      </SpaceBetween>
    </Container>
  );
}

/** CloudFormation drift property paths look like `/Properties/Timeout` —
 * strip the boilerplate prefix so what's left reads as a plain field name. */
function formatPropertyPath(path: string): string {
  return path.replace(/^\/?Properties\//, "");
}

function formatDriftValue(value: unknown): string {
  if (value === undefined) return "—";
  if (typeof value === "string") return value;
  return JSON.stringify(value);
}

function DriftFindingsList({
  findings,
  resources,
}: {
  findings: DriftFindingResponse[];
  resources: WorkloadResourceResponse[];
}) {
  if (findings.length === 0) {
    return (
      <Container>
        <Box color="text-body-secondary" padding="l" textAlign="center">
          No changes detected in the last scan.
        </Box>
      </Container>
    );
  }

  return (
    <SpaceBetween size="s">
      {findings.map((finding) => {
        const resource = resources.find((r) => r.id === finding.resourceId);
        const changedProperties = Object.keys(finding.expected ?? {});
        return (
          <Container
            header={
              <Header
                description={`Detected ${new Date(finding.detectedAt).toLocaleString()}`}
                variant="h3"
              >
                {resource?.name ?? finding.resourceId}
              </Header>
            }
            key={finding.id}
          >
            <SpaceBetween size="s">
              <StatusIndicator type={finding.driftType === "deleted" ? "error" : "warning"}>
                {finding.driftType === "modified"
                  ? "Changed outside Zerverless"
                  : finding.driftType === "deleted"
                    ? "Deleted outside Zerverless"
                    : "Not managed by CloudFormation"}
              </StatusIndicator>

              {finding.driftType === "modified" && changedProperties.length > 0 && (
                <SpaceBetween size="xs">
                  {changedProperties.map((property) => (
                    <Box key={property}>
                      <Box fontWeight="bold">{formatPropertyPath(property)}</Box>
                      <Box color="text-body-secondary" fontSize="body-s">
                        Was <code>{formatDriftValue(finding.expected?.[property])}</code>, now{" "}
                        <code>{formatDriftValue(finding.actual?.[property])}</code>
                      </Box>
                    </Box>
                  ))}
                </SpaceBetween>
              )}
              {finding.driftType === "deleted" && (
                <Box color="text-body-secondary">
                  This resource no longer exists in AWS, but Zerverless still expects it.
                </Box>
              )}
              {finding.driftType === "unmanaged" && (
                <Box color="text-body-secondary">
                  This resource exists in AWS but isn't tracked by any CloudFormation stack, so
                  Zerverless can't tell what it should look like.
                </Box>
              )}
            </SpaceBetween>
          </Container>
        );
      })}
    </SpaceBetween>
  );
}
