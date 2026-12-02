import Box from "@cloudscape-design/components/box";
import SpaceBetween from "@cloudscape-design/components/space-between";
import StatusIndicator from "@cloudscape-design/components/status-indicator";
import type { StatusIndicatorProps } from "@cloudscape-design/components/status-indicator";
import type {
  AwsConnectionCheckResponse,
  AwsConnectionValidationReportResponse,
} from "@zerverless/contracts";

const CHECK_STATUS_INDICATOR: Record<
  AwsConnectionCheckResponse["status"],
  StatusIndicatorProps.Type
> = {
  passed: "success",
  failed: "error",
  skipped: "pending",
};

/**
 * Every check, in the order the validator ran them, with the exact
 * remediation text on any failure — docs/architecture.md's Failure Handling
 * requires errors to be actionable, not just visible.
 */
export function ValidationReport({ report }: { report: AwsConnectionValidationReportResponse }) {
  return (
    <SpaceBetween size="s">
      <Box color="text-body-secondary" fontSize="body-s">
        Last validated {new Date(report.validatedAt).toLocaleString()}
      </Box>
      {report.checks.map((check) => (
        <Box key={check.id}>
          <StatusIndicator type={CHECK_STATUS_INDICATOR[check.status]}>
            {check.label}
          </StatusIndicator>
          {check.status === "failed" && check.remediation && (
            <Box color="text-status-error" fontSize="body-s" padding={{ left: "xxl" }}>
              {check.remediation}
            </Box>
          )}
        </Box>
      ))}
    </SpaceBetween>
  );
}
