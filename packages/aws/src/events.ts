import { EventBridgeClient, PutEventsCommand } from "@aws-sdk/client-eventbridge";

export function createEventBridgeClient(): EventBridgeClient {
  return new EventBridgeClient({});
}

export interface PublishEventParams {
  eventBusName: string;
  source: string;
  detailType: string;
  detail: unknown;
}

export async function publishEvent(
  client: EventBridgeClient,
  params: PublishEventParams,
): Promise<void> {
  await client.send(
    new PutEventsCommand({
      Entries: [
        {
          EventBusName: params.eventBusName,
          Source: params.source,
          DetailType: params.detailType,
          Detail: JSON.stringify(params.detail),
        },
      ],
    }),
  );
}
