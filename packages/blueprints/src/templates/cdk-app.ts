/** Renders the generated project's CDK entry point — always one stack, `AppStack`. */
export function renderCdkApp(): string {
  return `#!/usr/bin/env node
import { App } from "aws-cdk-lib";

import { AppStack } from "./src/stacks/app-stack.js";

const app = new App();
new AppStack(app, "AppStack");

app.synth();
`;
}
