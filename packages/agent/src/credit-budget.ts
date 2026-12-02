/**
 * The AI-usage budget check `poll-monitoring-configs.ts` runs before
 * spending any Bedrock tokens (ADR 032). "Credits" are an internal usage
 * unit, not money: there is no billing in the self-hosted engine (ADR 036),
 * the budget only caps Bedrock spend in the installation's own account. Deliberately synchronous/pure — the caller is
 * responsible for reading current usage and persisting the updated total;
 * this module only decides whether a run may proceed.
 */
export interface CreditBudgetCheckInput {
  creditBudgetPerRun: number;
  creditBudgetPerMonth: number;
  creditsUsedThisMonth: number;
  estimatedCreditsForThisRun: number;
}

export type CreditBudgetDecision =
  | { allowed: true }
  | { allowed: false; reason: "run-budget-exceeded" | "monthly-budget-exceeded" };

export function checkCreditBudget(input: CreditBudgetCheckInput): CreditBudgetDecision {
  if (input.estimatedCreditsForThisRun > input.creditBudgetPerRun) {
    return { allowed: false, reason: "run-budget-exceeded" };
  }
  if (input.creditsUsedThisMonth + input.estimatedCreditsForThisRun > input.creditBudgetPerMonth) {
    return { allowed: false, reason: "monthly-budget-exceeded" };
  }
  return { allowed: true };
}
