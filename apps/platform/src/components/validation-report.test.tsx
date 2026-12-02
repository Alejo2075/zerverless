import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ValidationReport } from "./validation-report";

describe("ValidationReport", () => {
  it("shows the remediation text under a failed check", () => {
    render(
      <ValidationReport
        report={{
          validatedAt: new Date().toISOString(),
          status: "failed",
          checks: [
            { id: "assume-read-role", label: "Assume the read role", status: "passed" },
            {
              id: "read-permissions",
              label: "Read permissions",
              status: "failed",
              remediation: "Re-launch the Zerverless stack to update the role.",
            },
          ],
        }}
      />,
    );

    expect(screen.getByText("Assume the read role")).toBeInTheDocument();
    expect(screen.getByText("Read permissions")).toBeInTheDocument();
    expect(
      screen.getByText("Re-launch the Zerverless stack to update the role."),
    ).toBeInTheDocument();
  });

  it("shows no remediation text for passed or skipped checks", () => {
    render(
      <ValidationReport
        report={{
          validatedAt: new Date().toISOString(),
          status: "connected",
          checks: [
            { id: "assume-read-role", label: "Assume the read role", status: "passed" },
            { id: "cdk-bootstrap", label: "CDK bootstrap", status: "skipped" },
          ],
        }}
      />,
    );

    expect(screen.queryByText(/re-launch/i)).not.toBeInTheDocument();
  });
});
