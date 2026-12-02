import { describe, expect, it } from "vitest";

import {
  assertDiscoveryTransition,
  canTransitionDiscovery,
  isDiscoveryTerminal,
} from "../src/discovery.js";

describe("discovery status transitions", () => {
  it("allows the fixed pipeline order", () => {
    expect(canTransitionDiscovery("requested", "assuming-role")).toBe(true);
    expect(canTransitionDiscovery("assuming-role", "collecting")).toBe(true);
    expect(canTransitionDiscovery("collecting", "normalizing")).toBe(true);
    expect(canTransitionDiscovery("normalizing", "building-relationships")).toBe(true);
    expect(canTransitionDiscovery("building-relationships", "comparing-state")).toBe(true);
    expect(canTransitionDiscovery("comparing-state", "storing")).toBe(true);
    expect(canTransitionDiscovery("storing", "producing-findings")).toBe(true);
    expect(canTransitionDiscovery("producing-findings", "completed")).toBe(true);
  });

  it("allows any non-terminal state to fail", () => {
    expect(canTransitionDiscovery("collecting", "failed")).toBe(true);
  });

  it("rejects skipping a pipeline stage", () => {
    expect(canTransitionDiscovery("requested", "storing")).toBe(false);
    expect(() => assertDiscoveryTransition("requested", "storing")).toThrow(
      /cannot become/,
    );
  });

  it("rejects transitioning out of a terminal status", () => {
    expect(canTransitionDiscovery("completed", "requested")).toBe(false);
    expect(() => assertDiscoveryTransition("failed", "requested")).toThrow(/terminal/);
  });

  it("identifies terminal statuses", () => {
    expect(isDiscoveryTerminal("completed")).toBe(true);
    expect(isDiscoveryTerminal("failed")).toBe(true);
    expect(isDiscoveryTerminal("collecting")).toBe(false);
  });
});
