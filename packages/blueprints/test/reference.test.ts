import { describe, expect, it } from "vitest";

import { buildReferenceSnippets } from "../src/reference.js";

describe("buildReferenceSnippets", () => {
  it("returns one snippet per template", () => {
    const snippets = buildReferenceSnippets();
    const titles = snippets.map((snippet) => snippet.title);

    expect(titles).toContain("CDK app entry point (bin/app.ts)");
    expect(titles).toContain("CDK stack (src/stacks/app-stack.ts)");
    expect(titles).toContain("Lambda handler skeleton");
    expect(titles).toContain("Lambda handler test");
    expect(titles).toContain("README");
  });

  it("every snippet has non-empty content", () => {
    const snippets = buildReferenceSnippets();
    for (const snippet of snippets) {
      expect(snippet.content.length).toBeGreaterThan(0);
    }
  });

  it("the CDK stack snippet declares the sample resources", () => {
    const snippets = buildReferenceSnippets();
    const stack = snippets.find((snippet) => snippet.title.includes("CDK stack"));

    expect(stack?.content).toContain("OrdersTable");
    expect(stack?.content).toContain("CreateOrder");
    expect(stack?.content).toContain("class AppStack extends Stack");
  });
});
