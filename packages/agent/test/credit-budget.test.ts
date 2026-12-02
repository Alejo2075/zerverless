import { describe, expect, it } from "vitest";

import { checkCreditBudget } from "../src/credit-budget.js";

describe("checkCreditBudget", () => {
  it("allows a run within both budgets", () => {
    const decision = checkCreditBudget({
      creditBudgetPerRun: 10,
      creditBudgetPerMonth: 100,
      creditsUsedThisMonth: 20,
      estimatedCreditsForThisRun: 5,
    });
    expect(decision).toEqual({ allowed: true });
  });

  it("rejects a run that exceeds its own per-run budget", () => {
    const decision = checkCreditBudget({
      creditBudgetPerRun: 10,
      creditBudgetPerMonth: 100,
      creditsUsedThisMonth: 0,
      estimatedCreditsForThisRun: 15,
    });
    expect(decision).toEqual({ allowed: false, reason: "run-budget-exceeded" });
  });

  it("rejects a run that would exceed the monthly budget", () => {
    const decision = checkCreditBudget({
      creditBudgetPerRun: 10,
      creditBudgetPerMonth: 100,
      creditsUsedThisMonth: 95,
      estimatedCreditsForThisRun: 8,
    });
    expect(decision).toEqual({ allowed: false, reason: "monthly-budget-exceeded" });
  });
});
