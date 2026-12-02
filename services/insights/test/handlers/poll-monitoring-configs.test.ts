import type { MonitoringConfig, WorkloadModel } from "@zerverless/domain";
import { InMemoryTable } from "@zerverless/testing";
import { beforeEach, describe, expect, it } from "vitest";

import { createPollMonitoringConfigsHandler } from "../../src/handlers/poll-monitoring-configs.js";
import { FindingRepository } from "../../src/repositories/finding-repository.js";
import { MonitoringConfigRepository, MonitoringRunRepository } from "../../src/repositories/monitoring-repository.js";
import { WorkloadModelReader } from "../../src/repositories/workload-model-reader.js";

const now = new Date().toISOString();

describe("poll-monitoring-configs handler", () => {
  let table: InMemoryTable;

  beforeEach(async () => {
    table = new InMemoryTable();

    const model: WorkloadModel = {
      workspaceId: "ws_1",
      projectId: "proj_1",
      environmentName: "prod",
      id: "wm_1",
      status: "ready",
      lastDiscoveryId: "disc_1",
      createdAt: now,
      resources: [],
      relationships: [],
      updatedAt: now,
    };
    await table.put({ PK: "WORKSPACE#ws_1#WORKLOADMODEL", SK: "PROJECT#proj_1#ENV#prod", ...model });
  });

  function buildHandler() {
    return createPollMonitoringConfigsHandler({
      configs: new MonitoringConfigRepository(table),
      runs: new MonitoringRunRepository(table),
      workloadModels: new WorkloadModelReader(table),
      findings: new FindingRepository(table),
    });
  }

  it("runs a scan for an enabled config with no prior run and records a completed MonitoringRun", async () => {
    const configs = new MonitoringConfigRepository(table);
    const config: MonitoringConfig = {
      workspaceId: "ws_1",
      projectId: "proj_1",
      environmentName: "prod",
      enabled: true,
      scheduleExpression: "rate(15 minutes)",
      creditBudgetPerRun: 10,
      creditBudgetPerMonth: 100,
      categories: [],
      updatedAt: now,
    };
    await configs.save(config);

    const handler = buildHandler();
    await handler();

    const runs = await new MonitoringRunRepository(table).listForWorkspace("ws_1");
    expect(runs).toHaveLength(1);
    expect(runs[0]?.status).toBe("completed");
  });

  it("marks the run budget-exceeded and skips the scan when the monthly budget is already spent", async () => {
    const configs = new MonitoringConfigRepository(table);
    const config: MonitoringConfig = {
      workspaceId: "ws_1",
      projectId: "proj_1",
      environmentName: "prod",
      enabled: true,
      scheduleExpression: "rate(15 minutes)",
      creditBudgetPerRun: 10,
      creditBudgetPerMonth: 0,
      categories: [],
      updatedAt: now,
    };
    await configs.save(config);

    const handler = buildHandler();
    await handler();

    const runs = await new MonitoringRunRepository(table).listForWorkspace("ws_1");
    expect(runs).toHaveLength(1);
    expect(runs[0]?.status).toBe("budget-exceeded");
  });

  it("skips a disabled config entirely", async () => {
    const configs = new MonitoringConfigRepository(table);
    await configs.save({
      workspaceId: "ws_1",
      projectId: "proj_1",
      environmentName: "prod",
      enabled: false,
      scheduleExpression: "rate(15 minutes)",
      creditBudgetPerRun: 10,
      creditBudgetPerMonth: 100,
      categories: [],
      updatedAt: now,
    });

    const handler = buildHandler();
    await handler();

    const runs = await new MonitoringRunRepository(table).listForWorkspace("ws_1");
    expect(runs).toHaveLength(0);
  });
});
