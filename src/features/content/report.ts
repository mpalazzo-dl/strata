/**
 * Run a report = evaluate a set of rules over the audited content, returning
 * findings + a real-hit count per rule (placeholders like "semantics
 * unavailable" don't count). Pure aside from the timestamp.
 */
import { getRule } from './rules';
import type { AuditContent, Finding, ReportResult, RuleContext } from './types';

export async function runReport(
  ruleIds: string[],
  content: AuditContent,
  ctx: RuleContext,
  now: number = Date.now(),
): Promise<ReportResult> {
  const findings: Finding[] = [];
  const counts: Record<string, number> = {};

  for (const id of ruleIds) {
    const rule = getRule(id);
    if (!rule) continue;
    const ruleFindings = await rule.evaluate(content, ctx);
    counts[id] = ruleFindings.filter((f) => f.targetType !== 'none').length;
    findings.push(...ruleFindings);
  }

  return { at: now, findings, counts };
}
