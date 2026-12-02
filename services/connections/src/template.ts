import { CURRENT_TEMPLATE_VERSION } from "@zerverless/domain";

/**
 * File name of the published customer template. Derived from the domain's
 * version constant rather than hardcoded, so bumping the template version in
 * one place cannot leave the service pointing at the old file.
 * `infrastructure/customer-templates/synthesize.ts` writes the matching name.
 */
export const TEMPLATE_FILE_NAME = `aws-connect-v${CURRENT_TEMPLATE_VERSION}.json`;
