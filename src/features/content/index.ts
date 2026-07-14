/**
 * Public API of the content-health feature (Phase 5). Pure rule engine + report
 * store + the Content Semantics seam; the shell's ContentView drives it and each
 * finding launches a command. Depends on `data` (audit records / content model).
 */
export { RULES, getRule, isEmpty } from './rules';
export { runReport } from './report';
export { unavailableSemantics, createSemanticsSource } from './semantics';
export type { SemanticsRequest } from './semantics';
export { listReports, createReport, deleteReport, recordReportRun } from './store';
export type {
  Rule,
  RuleContext,
  AuditContent,
  Finding,
  Severity,
  Report,
  ReportResult,
  SemanticsSource,
  SemanticsStatus,
} from './types';
