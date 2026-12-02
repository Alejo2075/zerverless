import {
  paginateGetResources,
  ResourceGroupsTaggingAPIClient,
} from "@aws-sdk/client-resource-groups-tagging-api";

import type { AwsCredentials } from "../sts.js";

/**
 * Fetches every taggable resource's tags in one paginated sweep — the basis
 * for grouping discovered resources by application (ADR 020), not one
 * `ListTags`/`GetTags` call per resource per service. Uses only
 * `tag:GetResources`, already granted on the customer read role (ADR 014's
 * READ_POLICY_ACTIONS anticipated this exact use case).
 */
export async function collectResourceTags(
  credentials: AwsCredentials,
  region: string,
): Promise<Map<string, Record<string, string>>> {
  const client = new ResourceGroupsTaggingAPIClient({ region, credentials });
  const tagsByArn = new Map<string, Record<string, string>>();

  for await (const page of paginateGetResources({ client }, {})) {
    for (const mapping of page.ResourceTagMappingList ?? []) {
      if (!mapping.ResourceARN) continue;
      const tags: Record<string, string> = {};
      for (const tag of mapping.Tags ?? []) {
        if (tag.Key) tags[tag.Key] = tag.Value ?? "";
      }
      tagsByArn.set(mapping.ResourceARN, tags);
    }
  }

  return tagsByArn;
}
