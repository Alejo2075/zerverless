import {
  monitoringConfigGsi1Sk,
  monitoringConfigKey,
  monitoringRunKey,
  monitoringRunPartitionKey,
  MONITORING_CONFIG_ENABLED_GSI1_PK,
} from "@zerverless/aws";
import type { TableClient } from "@zerverless/aws";
import type { MonitoringConfig, MonitoringRun } from "@zerverless/domain";

export class MonitoringConfigRepository {
  constructor(private readonly table: TableClient) {}

  async get(
    workspaceId: string,
    projectId: string,
    environmentName: string,
  ): Promise<MonitoringConfig | undefined> {
    return this.table.get<MonitoringConfig>(monitoringConfigKey(workspaceId, projectId, environmentName));
  }

  /** Sparse GSI1 index: only writes GSI1PK/GSI1SK when enabled, so `listEnabled` never scans disabled configs. */
  async save(config: MonitoringConfig): Promise<void> {
    const item: Record<string, unknown> = {
      ...config,
      ...monitoringConfigKey(config.workspaceId, config.projectId, config.environmentName),
    };
    if (config.enabled) {
      item.GSI1PK = MONITORING_CONFIG_ENABLED_GSI1_PK;
      item.GSI1SK = monitoringConfigGsi1Sk(config.workspaceId, config.projectId, config.environmentName);
    }
    await this.table.put(item);
  }

  async listEnabled(): Promise<MonitoringConfig[]> {
    return this.table.queryGsi1<MonitoringConfig>(MONITORING_CONFIG_ENABLED_GSI1_PK);
  }
}

interface MonitoringRunItem extends MonitoringRun {
  PK: string;
  SK: string;
  [key: string]: unknown;
}

export class MonitoringRunRepository {
  constructor(private readonly table: TableClient) {}

  async create(run: MonitoringRun): Promise<void> {
    await this.table.putIfNotExists({ ...run, ...monitoringRunKey(run.workspaceId, run.id) });
  }

  async save(run: MonitoringRun): Promise<void> {
    await this.table.put({ ...run, ...monitoringRunKey(run.workspaceId, run.id) });
  }

  async listForWorkspace(workspaceId: string): Promise<MonitoringRun[]> {
    const items = await this.table.queryByPartitionKey<MonitoringRunItem>(monitoringRunPartitionKey(workspaceId));
    return items.map((item) => {
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { PK, SK, ...run } = item;
      return run;
    });
  }
}
