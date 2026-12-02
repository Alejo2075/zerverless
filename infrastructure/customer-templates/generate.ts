#!/usr/bin/env node
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

import { renderAwsConnectTemplate, TEMPLATE_OUTPUT_PATH } from "./synthesize.js";

/**
 * Writes the customer connection template into `customer-templates/published/`,
 * where it is committed to git and published by ConnectionsServiceStack's
 * public templates bucket. Committing the
 * generated artifact is deliberate: this is the security document customers
 * launch in their own accounts, so a change to it should show up as a reviewable
 * diff in a pull request. `aws-connect-template.test.ts` fails if the committed
 * file drifts from what this script produces.
 */
mkdirSync(dirname(TEMPLATE_OUTPUT_PATH), { recursive: true });
writeFileSync(TEMPLATE_OUTPUT_PATH, renderAwsConnectTemplate(), "utf8");
process.stdout.write(`Wrote ${TEMPLATE_OUTPUT_PATH}\n`);
