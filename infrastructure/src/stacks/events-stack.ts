import { Stack, type StackProps } from "aws-cdk-lib";
import { EventBus } from "aws-cdk-lib/aws-events";
import { StringParameter } from "aws-cdk-lib/aws-ssm";
import type { Construct } from "constructs";

import type { StageConfig } from "../../config/stage.js";

export interface EventsStackProps extends StackProps {
  config: StageConfig;
}

/**
 * One custom EventBridge bus, shared across all services (docs/architecture.md).
 * No rules or consumers exist yet — services/identity is only the first
 * publisher (WorkspaceCreated); Phase 10 (Monetize) adds the first subscriber.
 */
export class EventsStack extends Stack {
  public readonly eventBus: EventBus;

  constructor(scope: Construct, id: string, props: EventsStackProps) {
    super(scope, id, props);
    const { config } = props;

    this.eventBus = new EventBus(this, "CoreEventBus", {
      eventBusName: `zerverless-events-${config.stage}`,
    });

    new StringParameter(this, "EventBusNameParameter", {
      parameterName: `/zerverless/${config.stage}/events/bus-name`,
      stringValue: this.eventBus.eventBusName,
    });
  }
}
