/** Parses EventBridge's `rate(<value> <unit>)` syntax into milliseconds — the only schedule form `MonitoringConfig.scheduleExpression` supports (cron is not parsed). */
export function parseRateExpressionMs(expression: string): number | undefined {
  const match = /^rate\((\d+)\s+(minute|minutes|hour|hours|day|days)\)$/.exec(expression.trim());
  if (!match?.[1] || !match[2]) return undefined;
  const value = Number(match[1]);
  const unit = match[2];
  const unitMs = unit.startsWith("minute") ? 60_000 : unit.startsWith("hour") ? 3_600_000 : 86_400_000;
  return value * unitMs;
}
