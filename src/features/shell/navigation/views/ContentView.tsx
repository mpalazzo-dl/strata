import { PageAppSDK } from '@contentful/app-sdk';
import { Badge, Button, Checkbox, Flex, Heading, Note, Spinner, Text, TextInput } from '@contentful/f36-components';
import tokens from '@contentful/f36-tokens';
import { useSDK } from '@contentful/react-apps-toolkit';
import { css } from 'emotion';
import { useMemo, useState } from 'react';
import { getCommand } from '../../../commands';
import type { CommandDef } from '../../../commands';
import { useAsync, useStrataData } from '../../../data';
import {
  RULES,
  createReport,
  createSemanticsSource,
  deleteReport,
  getRule,
  listReports,
  recordReportRun,
  runReport,
} from '../../../content';
import type { Finding, Report, ReportResult, SemanticsRequest, Severity } from '../../../content';
import CommandFlow from '../../command/CommandFlow';

/**
 * Content Health (Phase 5) — a schema-aware "health beat" on the space. Pick
 * rules, run a report → findings grouped by rule; each finding opens in
 * Contentful (fix), and reports are saved + re-runnable (trend). Pillar-B
 * (Content Semantics) rules degrade to a "needs index" note until wired.
 */

const sevTone: Record<Severity, 'negative' | 'warning' | 'secondary'> = {
  error: 'negative',
  warn: 'warning',
  info: 'secondary',
};

const styles = {
  section: css({ display: 'flex', flexDirection: 'column', gap: tokens.spacingXs }),
  chips: css({ display: 'flex', flexWrap: 'wrap', gap: tokens.spacing2Xs }),
  finding: css({
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingXs,
    padding: `${tokens.spacing2Xs} ${tokens.spacingS}`,
    background: tokens.colorWhite,
    border: `1px solid ${tokens.gray200}`,
    borderRadius: tokens.borderRadiusMedium,
  }),
  mono: css({ fontFamily: tokens.fontStackMonospace, fontSize: 11, color: tokens.gray600 }),
};

const MAX_SHOWN = 50;

const ContentView = () => {
  const data = useStrataData();
  const sdk = useSDK<PageAppSDK>();

  // Live Content Semantics source (Pillar B) — uses the CMA client's raw HTTP
  // (app-identity auth) if present; auto-detects via the search-index status and
  // degrades to "unavailable" on no index / no permission / non-master env.
  const semantics = useMemo(() => {
    const raw = (sdk.cma as unknown as { raw?: SemanticsRequest }).raw;
    return createSemanticsSource(raw, { spaceId: sdk.ids.space, environmentId: sdk.ids.environment });
  }, [sdk]);

  const load = useAsync(async () => {
    const [contentTypes, entries, assets, locales] = await Promise.all([
      data.getContentTypes(),
      data.getAuditEntries(),
      data.getAuditAssets(),
      data.getLocales(),
    ]);
    return { contentTypes, entries, assets, locales };
  }, [data]);

  const [selected, setSelected] = useState<Set<string>>(
    () => new Set(RULES.filter((r) => r.pillar === 'schema').map((r) => r.id)),
  );
  const [result, setResult] = useState<ReportResult | null>(null);
  const [running, setRunning] = useState(false);
  const [reports, setReports] = useState<Report[]>(() => listReports());
  const [saveName, setSaveName] = useState('');
  /** Per-rule page index (0-based) for the findings list. */
  const [pages, setPages] = useState<Record<string, number>>({});
  const setPage = (ruleId: string, p: number) => setPages((prev) => ({ ...prev, [ruleId]: p }));
  /** F5.3 — findings selected for a bulk command; F5.1 — content-types toggle. */
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [bulkCmd, setBulkCmd] = useState<CommandDef | null>(null);
  const [showTypes, setShowTypes] = useState(false);

  const togglePick = (id: string) =>
    setPicked((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });

  // F5.1 — content-type browser + counts (entries per type, fields, ref fields).
  const typeCounts = useMemo(() => {
    if (load.status !== 'ready') return [];
    const counts = new Map<string, number>();
    for (const e of load.data.entries) counts.set(e.contentTypeId, (counts.get(e.contentTypeId) ?? 0) + 1);
    return load.data.contentTypes
      .map((ct) => ({
        id: ct.id,
        name: ct.name,
        entries: counts.get(ct.id) ?? 0,
        fields: ct.fieldCount,
        refs: ct.fields.filter((f) => f.linkType).length,
      }))
      .sort((a, b) => b.entries - a.entries);
  }, [load]);

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });

  const byRule = useMemo(() => {
    const m = new Map<string, Finding[]>();
    for (const f of result?.findings ?? []) {
      const arr = m.get(f.ruleId) ?? [];
      arr.push(f);
      m.set(f.ruleId, arr);
    }
    return m;
  }, [result]);

  const runNow = async (ruleIds: string[], reportId?: string) => {
    if (load.status !== 'ready' || ruleIds.length === 0) return;
    setRunning(true);
    const { contentTypes, entries, assets, locales } = load.data;
    const res = await runReport(ruleIds, { entries, assets }, { contentTypes, locales, semantics });
    setResult(res);
    setPages({}); // fresh run → every group back to page 1
    setPicked(new Set());
    if (reportId) {
      recordReportRun(reportId, res.counts);
      setReports(listReports());
    }
    setRunning(false);
  };

  const openFix = (f: Finding) => {
    if (f.targetType === 'entry') sdk.navigator.openEntry(f.targetId);
    else if (f.targetType === 'asset') sdk.navigator.openAsset(f.targetId);
  };

  const saveReport = () => {
    if (selected.size === 0) return;
    createReport(saveName, [...selected]);
    setSaveName('');
    setReports(listReports());
  };

  const ranRuleIds = result ? Object.keys(result.counts) : [];

  return (
    <Flex flexDirection="column" gap="spacingM" className={css({ height: '100%' })}>
      <Flex alignItems="center" gap="spacingS">
        <Heading marginBottom="none">Content Health</Heading>
        <Text fontColor="gray500" fontSize="fontSizeS">
          schema-aware checks on your space — run, fix, save & re-run
        </Text>
      </Flex>

      {load.status === 'loading' && (
        <Flex alignItems="center" gap="spacingXs">
          <Spinner size="small" />
          <Text fontColor="gray600">Loading content model + entries…</Text>
        </Flex>
      )}
      {load.status === 'error' && <Note variant="negative">{load.error}</Note>}

      {load.status === 'ready' && (
        <>
          {/* F5.1 — content-type browser + counts */}
          <div className={styles.section}>
            <Flex alignItems="center" gap="spacingXs">
              <Text fontWeight="fontWeightMedium">Content types ({typeCounts.length})</Text>
              <Button size="small" variant="transparent" onClick={() => setShowTypes((v) => !v)}>
                {showTypes ? 'hide' : 'show'}
              </Button>
            </Flex>
            {showTypes &&
              typeCounts.map((t) => (
                <div key={t.id} className={styles.finding}>
                  <div className={css({ flex: 1, minWidth: 0 })}>
                    <Text fontSize="fontSizeS" fontWeight="fontWeightMedium">
                      {t.name}
                    </Text>
                    <div className={styles.mono}>{t.id}</div>
                  </div>
                  <Badge variant="primary">{t.entries} entries</Badge>
                  <Text fontColor="gray500" fontSize="fontSizeS">
                    {t.fields} fields · {t.refs} refs
                  </Text>
                </div>
              ))}
          </div>

          {/* Rule picker */}
          <div className={styles.section}>
            <Text fontWeight="fontWeightMedium">Checks</Text>
            <div className={styles.chips}>
              {RULES.map((r) => (
                <Button
                  key={r.id}
                  size="small"
                  variant={selected.has(r.id) ? 'primary' : 'secondary'}
                  onClick={() => toggle(r.id)}
                  title={r.description}
                >
                  {r.title}
                  {r.pillar === 'semantics' && ' ◐'}
                </Button>
              ))}
            </div>
            <Flex gap="spacingXs" alignItems="center">
              <Button
                variant="positive"
                size="small"
                isDisabled={selected.size === 0 || running}
                onClick={() => runNow([...selected])}
              >
                {running ? 'Running…' : `Run ${selected.size} check${selected.size === 1 ? '' : 's'} →`}
              </Button>
              <TextInput
                size="small"
                placeholder="Save as report…"
                value={saveName}
                onChange={(e) => setSaveName(e.target.value)}
                onKeyDown={(e: React.KeyboardEvent) => e.key === 'Enter' && saveReport()}
              />
              <Button size="small" variant="secondary" isDisabled={selected.size === 0} onClick={saveReport}>
                Save report
              </Button>
              <Text fontColor="gray500" fontSize="fontSizeS">
                ◐ = Content Semantics (needs index)
              </Text>
            </Flex>
          </div>

          {/* F5.3 — bulk act on selected entry findings, through the command engine
              (stages into the plan when ◧ Plan is on, else runs with dry-run + undo). */}
          {picked.size > 0 && (
            <Flex alignItems="center" gap="spacingXs" className={css({ position: 'sticky', top: 0, zIndex: 1 })}>
              <Text fontWeight="fontWeightMedium">{picked.size} selected</Text>
              <Button
                size="small"
                variant="negative"
                onClick={() => setBulkCmd(getCommand('unpublish-selection') ?? null)}
              >
                Unpublish selected →
              </Button>
              <Button
                size="small"
                variant="secondary"
                onClick={() => setBulkCmd(getCommand('archive-selection') ?? null)}
              >
                Archive selected →
              </Button>
              <Button size="small" variant="transparent" onClick={() => setPicked(new Set())}>
                clear
              </Button>
            </Flex>
          )}

          {/* Results grouped by rule */}
          {result && (
            <div className={styles.section}>
              {ranRuleIds.map((ruleId) => {
                const rule = getRule(ruleId);
                if (!rule) return null;
                const findings = byRule.get(ruleId) ?? [];
                const placeholder = findings.find((f) => f.targetType === 'none');
                const hits = findings.filter((f) => f.targetType !== 'none');
                const pageCount = Math.ceil(hits.length / MAX_SHOWN);
                const page = Math.min(pages[ruleId] ?? 0, Math.max(0, pageCount - 1));
                const start = page * MAX_SHOWN;
                const shown = hits.slice(start, start + MAX_SHOWN);
                return (
                  <div key={ruleId} className={styles.section}>
                    <Flex alignItems="center" gap="spacingXs">
                      <Badge variant={sevTone[rule.severity]}>{rule.severity}</Badge>
                      <Text fontWeight="fontWeightMedium">{rule.title}</Text>
                      <Text fontColor={hits.length ? 'gray700' : 'gray500'} fontSize="fontSizeS">
                        {hits.length} {hits.length === 1 ? 'finding' : 'findings'}
                      </Text>
                    </Flex>
                    {placeholder && <Note variant="neutral">{placeholder.detail}</Note>}
                    {shown.map((f) => (
                      <div key={`${f.ruleId}:${f.targetId}`} className={styles.finding}>
                        {f.targetType === 'entry' && (
                          <Checkbox
                            isChecked={picked.has(f.targetId)}
                            onChange={() => togglePick(f.targetId)}
                            aria-label="select"
                          />
                        )}
                        <Badge variant={f.targetType === 'asset' ? 'secondary' : 'primary'}>{f.targetType}</Badge>
                        <div className={css({ flex: 1, minWidth: 0 })}>
                          <Text fontSize="fontSizeS">{f.title}</Text>
                          <div className={styles.mono}>{f.detail}</div>
                        </div>
                        {f.fix && (
                          <Button size="small" variant="secondary" onClick={() => openFix(f)}>
                            Open ↗
                          </Button>
                        )}
                      </div>
                    ))}
                    {hits.length > MAX_SHOWN && (
                      <Flex alignItems="center" gap="spacingXs">
                        <Button
                          size="small"
                          variant="secondary"
                          isDisabled={page === 0}
                          onClick={() => setPage(ruleId, page - 1)}
                        >
                          ‹ Prev
                        </Button>
                        <Text fontColor="gray500" fontSize="fontSizeS">
                          {start + 1}–{Math.min(start + MAX_SHOWN, hits.length)} of {hits.length}
                        </Text>
                        <Button
                          size="small"
                          variant="secondary"
                          isDisabled={start + MAX_SHOWN >= hits.length}
                          onClick={() => setPage(ruleId, page + 1)}
                        >
                          Next ›
                        </Button>
                      </Flex>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Saved reports */}
          <div className={styles.section}>
            <Text fontWeight="fontWeightMedium">Saved reports</Text>
            {reports.length === 0 && <Note variant="neutral">None yet — pick checks and “Save report”.</Note>}
            {reports.map((rep) => {
              const total = rep.lastRun ? Object.values(rep.lastRun.counts).reduce((a, b) => a + b, 0) : null;
              return (
                <div key={rep.id} className={styles.finding}>
                  <div className={css({ flex: 1, minWidth: 0 })}>
                    <Text fontSize="fontSizeS" fontWeight="fontWeightMedium">
                      {rep.name}
                    </Text>
                    <div className={styles.mono}>
                      {rep.ruleIds.map((id) => getRule(id)?.title ?? id).join(' · ')}
                      {total !== null && ` — last run: ${total} findings`}
                    </div>
                  </div>
                  <Button
                    size="small"
                    variant="secondary"
                    isDisabled={running}
                    onClick={() => {
                      setSelected(new Set(rep.ruleIds));
                      void runNow(rep.ruleIds, rep.id);
                    }}
                  >
                    Re-run
                  </Button>
                  <Button
                    size="small"
                    variant="transparent"
                    onClick={() => {
                      deleteReport(rep.id);
                      setReports(listReports());
                    }}
                  >
                    ✕
                  </Button>
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* Bulk command on the selected findings — same CommandFlow / dry-run / plan. */}
      {bulkCmd && <CommandFlow command={bulkCmd} selection={[...picked]} onClose={() => setBulkCmd(null)} />}
    </Flex>
  );
};

export default ContentView;
