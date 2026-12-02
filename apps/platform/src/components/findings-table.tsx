import Badge from "@cloudscape-design/components/badge";
import Box from "@cloudscape-design/components/box";
import StatusIndicator from "@cloudscape-design/components/status-indicator";
import type { StatusIndicatorProps } from "@cloudscape-design/components/status-indicator";
import Table from "@cloudscape-design/components/table";
import { Link } from "@tanstack/react-router";
import type { FindingResponse } from "@zerverless/contracts";

export const SEVERITY_COLOR: Record<FindingResponse["severity"], "red" | "grey" | "blue"> = {
  critical: "red",
  high: "red",
  medium: "blue",
  low: "grey",
  info: "blue",
};

export const CATEGORY_LABEL: Record<FindingResponse["category"], string> = {
  cost: "Cost",
  security: "Security",
  reliability: "Reliability",
  performance: "Performance",
  scalability: "Scalability",
  observability: "Observability",
};

export const STATUS_INDICATOR: Record<FindingResponse["status"], StatusIndicatorProps.Type> = {
  open: "warning",
  investigating: "in-progress",
  "correction-proposed": "info",
  resolved: "success",
  dismissed: "stopped",
};

export const STATUS_LABEL: Record<FindingResponse["status"], string> = {
  open: "Open",
  investigating: "Investigating",
  "correction-proposed": "Correction proposed",
  resolved: "Resolved",
  dismissed: "Dismissed",
};

/**
 * Shared by Operate's and Optimize's findings lists — both are the same
 * `Finding` entity filtered by `source` (ADR 029); building this table twice
 * would let the two views drift.
 */
export function FindingsTable({
  findings,
  workspaceId,
  projectId,
  environmentName,
}: {
  findings: FindingResponse[];
  workspaceId: string;
  projectId: string;
  environmentName: string;
}) {
  return (
    <Table
      columnDefinitions={[
        {
          id: "severity",
          header: "Severity",
          cell: (item) => <Badge color={SEVERITY_COLOR[item.severity]}>{item.severity}</Badge>,
        },
        { id: "category", header: "Category", cell: (item) => CATEGORY_LABEL[item.category] },
        {
          id: "explanation",
          header: "Finding",
          cell: (item) => (
            <Link
              params={{ workspaceId, projectId, environmentName, findingId: item.id }}
              search={{ projectId, environmentName }}
              to="/workspaces/$workspaceId/$projectId/$environmentName/findings/$findingId"
            >
              {item.explanation}
            </Link>
          ),
          isRowHeader: true,
        },
        { id: "impact", header: "Impact", cell: (item) => item.impact },
        {
          id: "status",
          header: "Status",
          cell: (item) => (
            <StatusIndicator type={STATUS_INDICATOR[item.status]}>
              {STATUS_LABEL[item.status]}
            </StatusIndicator>
          ),
        },
        { id: "createdAt", header: "Detected", cell: (item) => new Date(item.createdAt).toLocaleString() },
      ]}
      empty={<Box color="text-body-secondary">No findings yet.</Box>}
      items={findings}
      variant="embedded"
    />
  );
}
