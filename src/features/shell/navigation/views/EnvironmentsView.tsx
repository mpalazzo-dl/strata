import {
  Badge,
  Button,
  Checkbox,
  Flex,
  Heading,
  Note,
  Select,
  Spinner,
  Switch,
  Text,
  TextInput,
  TextLink,
} from '@contentful/f36-components';
import { css } from 'emotion';
import tokens from '@contentful/f36-tokens';
import { Fragment, useEffect, useMemo, useState } from 'react';
import { useEnvClients, useEnvironments } from '../../../data';
import type { EntryRecord } from '../../../data';
import {
  allSelectableKeys,
  buildContentDiff,
  buildModelDiff,
  defaultSelection,
  entryDependencies,
  fieldChangeSummary,
  mergeableItems,
  missingDeps,
} from '../../../merge';
import type { DiffImpact, DiffItem, EntryDep, MergeDiff } from '../../../merge';
import { useMergeApplier, type MergeRunResult, type MergeTarget } from './useMergeApplier';

type DiffState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; diff: MergeDiff }
  | { status: 'error'; error: string };

type StepId = 'env' | 'models' | 'content' | 'confirm';
const STEPS: { id: StepId; label: string }[] = [
  { id: 'env', label: 'Select environments' },
  { id: 'models', label: 'Content models' },
  { id: 'content', label: 'Content entries' },
  { id: 'confirm', label: 'Review & merge' },
];

const IMPACT_BADGE: Record<DiffImpact, 'positive' | 'warning' | 'negative'> = {
  safe: 'positive',
  review: 'warning',
  breaking: 'negative',
};
const IMPACT_COLOR: Record<DiffImpact, string> = {
  safe: tokens.colorPositive,
  review: tokens.yellow600,
  breaking: tokens.colorNegative,
};
const OP_SIGN: Record<DiffItem['op'], string> = { add: '+', change: '~', remove: '−' };

const styles = {
  crumb: css({ flexWrap: 'wrap' }),
  crumbBtn: (active: boolean, reachable: boolean) =>
    css({
      background: 'none',
      border: 'none',
      padding: 0,
      font: 'inherit',
      fontWeight: active ? 700 : 500,
      color: active ? tokens.gray900 : reachable ? tokens.blue600 : tokens.gray400,
      cursor: reachable ? 'pointer' : 'default',
    }),
  picker: css({ minWidth: 170 }),
  card: css({
    border: `1px solid ${tokens.gray200}`,
    borderRadius: tokens.borderRadiusMedium,
    overflow: 'hidden',
    background: tokens.colorWhite,
  }),
  cardHead: (color: string) =>
    css({
      display: 'flex',
      alignItems: 'center',
      gap: tokens.spacingXs,
      padding: `${tokens.spacingXs} ${tokens.spacingM}`,
      borderLeft: `3px solid ${color}`,
    }),
  entryHead: css({
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingXs,
    padding: `${tokens.spacing2Xs} ${tokens.spacingS}`,
  }),
  clickable: css({ cursor: 'pointer', '&:hover': { background: tokens.gray100 } }),
  fieldsBox: css({
    borderTop: `1px solid ${tokens.gray200}`,
    background: tokens.gray100,
    padding: `${tokens.spacingXs} ${tokens.spacingM}`,
  }),
  fieldRow: css({
    fontFamily: tokens.fontStackMonospace,
    fontSize: tokens.fontSizeS,
    color: tokens.gray700,
    padding: '1px 0',
  }),
  footer: css({ marginTop: 'auto', paddingTop: tokens.spacingM, borderTop: `1px solid ${tokens.gray200}` }),
};

/** Load + diff two environments' content models. */
function useModelDiff(sourceEnv: string, targetEnv: string): DiffState {
  const { clientFor } = useEnvClients();
  const [state, setState] = useState<DiffState>({ status: 'idle' });

  useEffect(() => {
    if (!sourceEnv || !targetEnv || sourceEnv === targetEnv) {
      setState({ status: 'idle' });
      return;
    }
    let cancelled = false;
    setState({ status: 'loading' });
    Promise.all([clientFor(sourceEnv).getContentTypes(), clientFor(targetEnv).getContentTypes()])
      .then(([source, target]) => {
        if (!cancelled) setState({ status: 'ready', diff: buildModelDiff(source, target) });
      })
      .catch((e: unknown) => {
        if (!cancelled) setState({ status: 'error', error: e instanceof Error ? e.message : String(e) });
      });
    return () => {
      cancelled = true;
    };
  }, [clientFor, sourceEnv, targetEnv]);

  return state;
}

type ContentState =
  | { status: 'idle' }
  | { status: 'loading' }
  | {
      status: 'ready';
      diff: MergeDiff;
      sourceById: Map<string, EntryRecord>;
      /** Entry + asset ids present in the target (for dependency resolution). */
      targetIds: Set<string>;
      /** id → title for source entries + assets (dep display). */
      titleById: Map<string, string>;
    }
  | { status: 'error'; error: string };

/** Load + diff two environments' entries (+ assets, for dependency analysis). */
function useContentDiff(sourceEnv: string, targetEnv: string, enabled: boolean): ContentState {
  const { clientFor } = useEnvClients();
  const [state, setState] = useState<ContentState>({ status: 'idle' });

  useEffect(() => {
    if (!enabled || !sourceEnv || !targetEnv || sourceEnv === targetEnv) {
      setState({ status: 'idle' });
      return;
    }
    let cancelled = false;
    setState({ status: 'loading' });
    const src = clientFor(sourceEnv);
    const tgt = clientFor(targetEnv);
    Promise.all([src.getEntries(), tgt.getEntries(), src.getAssets(), tgt.getAssets()])
      .then(([sEntries, tEntries, sAssets, tAssets]) => {
        if (cancelled) return;
        setState({
          status: 'ready',
          diff: buildContentDiff(sEntries, tEntries),
          sourceById: new Map(sEntries.map((e) => [e.id, e])),
          targetIds: new Set([...tEntries.map((e) => e.id), ...tAssets.map((a) => a.id)]),
          titleById: new Map([
            ...sEntries.map((e) => [e.id, e.title] as const),
            ...sAssets.map((a) => [a.id, a.title] as const),
          ]),
        });
      })
      .catch((e: unknown) => {
        if (!cancelled) setState({ status: 'error', error: e instanceof Error ? e.message : String(e) });
      });
    return () => {
      cancelled = true;
    };
  }, [clientFor, sourceEnv, targetEnv, enabled]);

  return state;
}

/** One expandable content-model card (matches the Merge-app card shape). */
const ModelCard = ({ item, checked, onToggle }: { item: DiffItem; checked: boolean; onToggle: () => void }) => {
  const [open, setOpen] = useState(false);
  const hasFields = (item.fieldChanges?.length ?? 0) > 0;
  const change = item.op === 'change' ? fieldChangeSummary(item) : item.detail;
  return (
    <div className={styles.card}>
      <div
        className={css(styles.cardHead(IMPACT_COLOR[item.impact]), hasFields && styles.clickable)}
        onClick={hasFields ? () => setOpen((v) => !v) : undefined}
        role={hasFields ? 'button' : undefined}
      >
        <Text fontColor="gray400" className={css({ width: 12, fontFamily: tokens.fontStackMonospace })}>
          {hasFields ? (open ? '▾' : '▸') : ''}
        </Text>
        <Text fontColor="gray500" className={css({ fontFamily: tokens.fontStackMonospace })}>
          {OP_SIGN[item.op]}
        </Text>
        <Text fontWeight="fontWeightDemiBold">{item.title}</Text>
        <Badge variant={IMPACT_BADGE[item.impact]}>{item.impact}</Badge>
        <Text fontColor="gray600" fontSize="fontSizeS" className={css({ marginLeft: tokens.spacingXs })}>
          {change}
        </Text>
        <div
          className={css({ marginLeft: 'auto', display: 'flex', alignItems: 'center' })}
          onClick={(e) => e.stopPropagation()}
        >
          <Checkbox isChecked={checked} onChange={onToggle} aria-label={`Merge ${item.title}`} />
        </div>
      </div>
      {open && hasFields && (
        <div className={styles.fieldsBox}>
          <Text fontSize="fontSizeS" fontColor="gray500">
            SOURCE changes
          </Text>
          {item.fieldChanges!.map((fc) => (
            <div key={fc.fieldId} className={styles.fieldRow}>
              {fc.detail}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

/** An expandable content-entry row with its dependency-safety detail. */
const EntryRow = ({
  item,
  checked,
  onToggle,
  deps,
}: {
  item: DiffItem;
  checked: boolean;
  onToggle: () => void;
  deps: EntryDep[];
}) => {
  const [open, setOpen] = useState(false);
  const missing = missingDeps(deps);
  const hasDeps = deps.length > 0;
  const DEP_COLOR: Record<EntryDep['status'], string> = {
    satisfied: tokens.gray500,
    merging: tokens.colorPositive,
    missing: tokens.colorNegative,
  };
  const DEP_LABEL: Record<EntryDep['status'], string> = {
    satisfied: 'already in target',
    merging: 'being merged',
    missing: 'NOT merged',
  };
  return (
    <div className={styles.card}>
      <div
        className={css(styles.entryHead, hasDeps && styles.clickable)}
        onClick={hasDeps ? () => setOpen((v) => !v) : undefined}
        role={hasDeps ? 'button' : undefined}
      >
        <div onClick={(e) => e.stopPropagation()} className={css({ display: 'flex' })}>
          <Checkbox isChecked={checked} onChange={onToggle} aria-label={`Merge ${item.title}`} />
        </div>
        <Text fontColor="gray400" className={css({ width: 12, fontFamily: tokens.fontStackMonospace })}>
          {hasDeps ? (open ? '▾' : '▸') : ''}
        </Text>
        <Text fontColor="gray500" className={css({ fontFamily: tokens.fontStackMonospace })}>
          {OP_SIGN[item.op]}
        </Text>
        <Text fontWeight="fontWeightMedium" className={css({ flex: 1, minWidth: 0 })}>
          {item.title}
        </Text>
        {missing.length > 0 && (
          <Badge variant="negative">
            ⚠ {missing.length} dep{missing.length === 1 ? '' : 's'} not merged
          </Badge>
        )}
        <Text fontColor="gray600" fontSize="fontSizeS" className={css({ fontFamily: tokens.fontStackMonospace })}>
          {item.detail}
        </Text>
        <Badge variant={IMPACT_BADGE[item.impact]}>{item.impact}</Badge>
      </div>
      {open && hasDeps && (
        <div className={styles.fieldsBox}>
          <Text fontSize="fontSizeS" fontColor="gray500">
            REFERENCES ({deps.length})
          </Text>
          {deps.map((d) => (
            <div key={d.id} className={styles.fieldRow}>
              <span style={{ color: DEP_COLOR[d.status] }}>
                {d.status === 'missing' ? '⚠' : d.status === 'merging' ? '+' : '·'} {d.title}
              </span>
              <span style={{ color: tokens.gray400, marginLeft: 6 }}>[{d.kind.toLowerCase()}]</span>
              <span style={{ color: DEP_COLOR[d.status], marginLeft: 8 }}>— {DEP_LABEL[d.status]}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

/** Post-execute outcome panel — successes, failures (with reasons), draft notes. */
const MergeResults = ({
  result,
  onPromote,
  onNewMerge,
}: {
  result: MergeRunResult;
  onPromote?: () => void;
  onNewMerge: () => void;
}) => {
  const succeeded = result.steps.filter((s) => s.ok);
  const failed = result.steps.filter((s) => !s.ok);
  const drafts = succeeded.filter((s) => (s.message ?? '').includes('draft'));
  return (
    <Flex flexDirection="column" gap="spacingS">
      <Note variant={failed.length ? 'warning' : 'positive'}>
        {succeeded.length} succeeded{failed.length ? `, ${failed.length} failed` : ''}
        {result.branchCreated ? ` in new env “${result.targetEnvId}”` : ` in ${result.targetEnvId}`}.
        {result.reversible ? ' Undo is available in the job pill.' : ''}
      </Note>
      {failed.length > 0 && (
        <div className={styles.card}>
          <div className={css({ padding: tokens.spacingS })}>
            <Text fontWeight="fontWeightDemiBold">Failed steps</Text>
            {failed.map((s, i) => (
              <div key={i} className={styles.fieldRow}>
                <span style={{ color: tokens.colorNegative }}>✗ {s.label}</span>
                {s.message && <span style={{ color: tokens.gray700, marginLeft: 8 }}>— {s.message}</span>}
              </div>
            ))}
          </div>
        </div>
      )}
      {drafts.length > 0 && (
        <Note variant="neutral">
          {drafts.length} entr{drafts.length === 1 ? 'y' : 'ies'} merged as draft (publish skipped — usually a reference
          not present in the target). Merge the missing dependency, then re-run to publish.
        </Note>
      )}
      <Flex gap="spacingS">
        <Button variant="secondary" onClick={onNewMerge}>
          New merge
        </Button>
        {onPromote && (
          <Button variant="primary" onClick={onPromote}>
            Promote “{result.targetEnvId}” → active →
          </Button>
        )}
      </Flex>
    </Flex>
  );
};

const EnvironmentsView = () => {
  const envs = useEnvironments();
  const { activeEnvId, hasCmaToken } = useEnvClients();
  const { apply, applying, result, reset } = useMergeApplier();

  const [stepIndex, setStepIndex] = useState(0);
  const [sourceEnv, setSourceEnv] = useState('');
  const [targetEnv, setTargetEnv] = useState(activeEnvId);
  const [useIntegration, setUseIntegration] = useState(true);
  const [integrationName, setIntegrationName] = useState('');
  const [modelSel, setModelSel] = useState<Set<string>>(new Set());
  const [contentSel, setContentSel] = useState<Set<string>>(new Set());
  const [visitedContent, setVisitedContent] = useState(false);
  const [executed, setExecuted] = useState(false);

  useEffect(() => {
    if (envs.status === 'ready' && !sourceEnv) {
      const other = envs.environments.find((e) => e.id !== activeEnvId);
      if (other) setSourceEnv(other.id);
    }
  }, [envs, activeEnvId, sourceEnv]);

  useEffect(() => {
    if (sourceEnv && !integrationName) setIntegrationName(`merge-${sourceEnv}`);
  }, [sourceEnv, integrationName]);

  const diffTargetEnv = useIntegration ? activeEnvId : targetEnv;
  const diff = useModelDiff(sourceEnv, diffTargetEnv);
  const modelItems = diff.status === 'ready' ? diff.diff.items : [];
  const modelMergeable = useMemo(() => mergeableItems(modelItems), [modelItems]);

  const step = STEPS[stepIndex].id;
  useEffect(() => {
    if (step === 'content') setVisitedContent(true);
  }, [step]);
  const content = useContentDiff(sourceEnv, diffTargetEnv, visitedContent);
  const entryItems = content.status === 'ready' ? content.diff.items : [];
  const entryMergeable = useMemo(() => mergeableItems(entryItems), [entryItems]);
  const entrySourceById = content.status === 'ready' ? content.sourceById : undefined;
  const entryTargetIds = content.status === 'ready' ? content.targetIds : undefined;
  const entryTitleById = content.status === 'ready' ? content.titleById : undefined;

  useEffect(() => {
    if (diff.status === 'ready') setModelSel(defaultSelection(diff.diff.items));
  }, [diff]);
  useEffect(() => {
    if (content.status === 'ready') setContentSel(defaultSelection(content.diff.items));
  }, [content]);

  const toggleIn = (setter: typeof setModelSel) => (key: string) =>
    setter((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  const toggleModel = toggleIn(setModelSel);
  const toggleContent = toggleIn(setContentSel);

  const selectedModels = modelMergeable.filter((i) => modelSel.has(i.key)).length;
  const selectedEntries = entryMergeable.filter((i) => contentSel.has(i.key)).length;
  const selectedCount = selectedModels + selectedEntries;
  const manual = envs.status === 'unavailable';

  // Dependency safety: which entry refs are also being merged / already present.
  const selectedEntryIds = useMemo(
    () => new Set(entryMergeable.filter((i) => contentSel.has(i.key)).map((i) => i.id)),
    [entryMergeable, contentSel],
  );
  const depsFor = (id: string): EntryDep[] => {
    const e = entrySourceById?.get(id);
    if (!e || !entryTargetIds) return [];
    return entryDependencies(e, entryTargetIds, selectedEntryIds, (dep) => entryTitleById?.get(dep) ?? dep);
  };
  const missingDepTotal = useMemo(() => {
    if (!entrySourceById || !entryTargetIds) return 0;
    let n = 0;
    for (const item of entryMergeable) {
      if (!contentSel.has(item.key)) continue;
      const e = entrySourceById.get(item.id);
      if (e) n += missingDeps(entryDependencies(e, entryTargetIds, selectedEntryIds, () => '')).length;
    }
    return n;
  }, [entryMergeable, contentSel, entrySourceById, entryTargetIds, selectedEntryIds]);

  // Assets referenced by selected entries that aren't already in the target —
  // auto-merged alongside their entry (leaf dependency).
  const autoAssetIds = useMemo(() => {
    if (!entrySourceById || !entryTargetIds) return [];
    const ids = new Set<string>();
    for (const item of entryMergeable) {
      if (!contentSel.has(item.key)) continue;
      for (const ref of entrySourceById.get(item.id)?.refs ?? []) {
        if (ref.targetType === 'Asset' && !entryTargetIds.has(ref.targetId)) ids.add(ref.targetId);
      }
    }
    return [...ids];
  }, [entryMergeable, contentSel, entrySourceById, entryTargetIds]);
  const envValid =
    !!sourceEnv && sourceEnv !== diffTargetEnv && (useIntegration ? integrationName.trim() !== '' : targetEnv !== '');
  const maxReachable = envValid ? STEPS.length - 1 : 0;

  const target: MergeTarget = useIntegration
    ? { kind: 'integration', newEnvName: integrationName.trim() }
    : { kind: 'existing', envId: targetEnv };

  const runMerge = () => {
    const items = [...modelItems, ...entryItems];
    const selectedKeys = new Set([...modelSel, ...contentSel]);
    apply({ sourceEnv, target, items, selectedKeys, assetIds: autoAssetIds });
    setExecuted(true);
  };

  // M4 — promote the just-created integration env into active: re-run the wizard
  // with the branch as source and active as a direct target.
  const promoteToActive = () => {
    reset();
    setSourceEnv(result?.targetEnvId ?? integrationName);
    setUseIntegration(false);
    setTargetEnv(activeEnvId);
    setModelSel(new Set());
    setContentSel(new Set());
    setVisitedContent(false);
    setExecuted(false);
    setStepIndex(1);
  };

  const startOver = () => {
    reset();
    setExecuted(false);
    setStepIndex(0);
  };

  return (
    <Flex flexDirection="column" gap="spacingM" className={css({ height: '100%', overflow: 'auto' })}>
      <Heading marginBottom="none">Merge environments</Heading>

      {/* Step breadcrumb */}
      <Flex gap="spacingXs" alignItems="center" className={styles.crumb}>
        {STEPS.map((s, i) => (
          <Fragment key={s.id}>
            {i > 0 && <Text fontColor="gray400">›</Text>}
            <button
              type="button"
              className={styles.crumbBtn(i === stepIndex, i <= maxReachable)}
              disabled={i > maxReachable}
              onClick={() => setStepIndex(i)}
            >
              {s.label}
            </button>
          </Fragment>
        ))}
      </Flex>

      {envs.status === 'loading' && (
        <Flex alignItems="center" gap="spacingXs">
          <Spinner size="small" />
          <Text fontColor="gray600">Loading environments…</Text>
        </Flex>
      )}
      {!hasCmaToken && (
        <Note variant="neutral">
          Running on app identity — single-environment access. Add a CMA token in Settings to enumerate environments and
          enable branching + cross-environment writes.
        </Note>
      )}

      {/* ── Step 1: environments ── */}
      {step === 'env' && (envs.status === 'ready' || manual) && (
        <Flex flexDirection="column" gap="spacingM">
          {manual && (
            <Note variant="warning">
              Couldn&apos;t list environments{hasCmaToken ? '' : ' (app identity can’t enumerate them)'}. Enter
              environment ids manually.
            </Note>
          )}
          <Flex gap="spacingM" alignItems="flex-end" className={css({ flexWrap: 'wrap' })}>
            <Flex flexDirection="column" gap="spacing2Xs">
              <Text fontSize="fontSizeS" fontColor="gray600">
                Merge source
              </Text>
              {manual ? (
                <TextInput
                  size="small"
                  placeholder="source env id"
                  value={sourceEnv}
                  onChange={(e) => setSourceEnv(e.target.value)}
                  className={styles.picker}
                />
              ) : (
                <Select
                  size="small"
                  value={sourceEnv}
                  onChange={(e) => setSourceEnv(e.target.value)}
                  className={styles.picker}
                >
                  <Select.Option value="">Select…</Select.Option>
                  {envs.environments.map((env) => (
                    <Select.Option key={env.id} value={env.id}>
                      {env.name}
                      {env.isAlias ? ' (alias)' : ''}
                    </Select.Option>
                  ))}
                </Select>
              )}
            </Flex>
            <Text fontColor="gray500" className={css({ paddingBottom: 6 })}>
              →
            </Text>
            <Flex flexDirection="column" gap="spacing2Xs">
              <Text fontSize="fontSizeS" fontColor="gray600">
                Target
              </Text>
              {useIntegration ? (
                <TextInput
                  size="small"
                  placeholder="integration env name"
                  value={integrationName}
                  onChange={(e) => setIntegrationName(e.target.value)}
                  className={styles.picker}
                />
              ) : manual ? (
                <TextInput
                  size="small"
                  placeholder="target env id"
                  value={targetEnv}
                  onChange={(e) => setTargetEnv(e.target.value)}
                  className={styles.picker}
                />
              ) : (
                <Select
                  size="small"
                  value={targetEnv}
                  onChange={(e) => setTargetEnv(e.target.value)}
                  className={styles.picker}
                >
                  {envs.environments.map((env) => (
                    <Select.Option key={env.id} value={env.id}>
                      {env.name}
                      {env.id === activeEnvId ? ' (active)' : ''}
                    </Select.Option>
                  ))}
                </Select>
              )}
            </Flex>
          </Flex>
          <Switch
            isChecked={useIntegration}
            onChange={(e) => setUseIntegration(e.target.checked)}
            helpText={`Branch a new env off ${activeEnvId}, merge into it, leave the active environment untouched. Rollback = delete the branch.`}
          >
            Merge into a new integration environment
          </Switch>
          {sourceEnv && sourceEnv === diffTargetEnv && (
            <Note variant="neutral">Pick a source different from the target.</Note>
          )}
        </Flex>
      )}

      {/* ── Step 2: content models ── */}
      {step === 'models' && (
        <Flex flexDirection="column" gap="spacingS">
          <Text fontColor="gray600" fontSize="fontSizeS">
            Target <strong>{diffTargetEnv}</strong> ← Source <strong>{sourceEnv}</strong>. Merging a type that already
            exists overwrites the target&apos;s version.
          </Text>
          {diff.status === 'loading' && (
            <Flex alignItems="center" gap="spacingXs">
              <Spinner size="small" />
              <Text fontColor="gray600">Diffing content models…</Text>
            </Flex>
          )}
          {diff.status === 'error' && (
            <Note variant="negative" title="Couldn't diff the environments">
              {diff.error}
            </Note>
          )}
          {diff.status === 'ready' && modelMergeable.length === 0 && (
            <Note variant="positive">No diverging content models — nothing to merge here. Continue to content.</Note>
          )}
          {diff.status === 'ready' && modelMergeable.length > 0 && (
            <>
              <Flex justifyContent="space-between" alignItems="center">
                <Text fontWeight="fontWeightDemiBold">Diverging content types ({modelMergeable.length})</Text>
                <Flex gap="spacingS">
                  <TextLink as="button" onClick={() => setModelSel(allSelectableKeys(modelItems))}>
                    Select all
                  </TextLink>
                  <TextLink as="button" onClick={() => setModelSel(new Set())}>
                    Deselect all
                  </TextLink>
                </Flex>
              </Flex>
              <Flex flexDirection="column" gap="spacingXs">
                {modelMergeable.map((item) => (
                  <ModelCard
                    key={item.key}
                    item={item}
                    checked={modelSel.has(item.key)}
                    onToggle={() => toggleModel(item.key)}
                  />
                ))}
              </Flex>
            </>
          )}
        </Flex>
      )}

      {/* ── Step 3: content entries ── */}
      {step === 'content' && (
        <Flex flexDirection="column" gap="spacingS">
          <Text fontColor="gray600" fontSize="fontSizeS">
            Entries that differ between <strong>{sourceEnv}</strong> and <strong>{diffTargetEnv}</strong>. Merging an
            entry overwrites the target&apos;s version (or creates it).
          </Text>
          {content.status === 'loading' && (
            <Flex alignItems="center" gap="spacingXs">
              <Spinner size="small" />
              <Text fontColor="gray600">Diffing content entries…</Text>
            </Flex>
          )}
          {content.status === 'error' && (
            <Note variant="negative" title="Couldn't diff entries">
              {content.error}
            </Note>
          )}
          {content.status === 'ready' && entryMergeable.length === 0 && (
            <Note variant="positive">No differing entries — nothing to merge. Continue to review.</Note>
          )}
          {content.status === 'ready' && entryMergeable.length > 0 && (
            <>
              <Flex justifyContent="space-between" alignItems="center">
                <Text fontWeight="fontWeightDemiBold">Differing entries ({entryMergeable.length})</Text>
                <Flex gap="spacingS">
                  <TextLink as="button" onClick={() => setContentSel(allSelectableKeys(entryItems))}>
                    Select all
                  </TextLink>
                  <TextLink as="button" onClick={() => setContentSel(new Set())}>
                    Deselect all
                  </TextLink>
                </Flex>
              </Flex>
              {missingDepTotal > 0 && (
                <Note variant="warning">
                  {missingDepTotal} selected entr
                  {missingDepTotal === 1 ? 'y references a component' : 'ies reference components'} not included in this
                  merge — expand a flagged entry to see which. You can proceed, but those references may dangle.
                </Note>
              )}
              <Flex flexDirection="column" gap="spacing2Xs">
                {entryMergeable.map((item) => (
                  <EntryRow
                    key={item.key}
                    item={item}
                    checked={contentSel.has(item.key)}
                    onToggle={() => toggleContent(item.key)}
                    deps={depsFor(item.id)}
                  />
                ))}
              </Flex>
              <Text fontColor="gray500" fontSize="fontSizeS">
                Diff compares up to the read cap per environment; large spaces may show a subset.
              </Text>
            </>
          )}
        </Flex>
      )}

      {/* ── Step 4: review & merge ── */}
      {step === 'confirm' && (
        <Flex flexDirection="column" gap="spacingS">
          <Text fontWeight="fontWeightDemiBold">Review &amp; merge</Text>
          <div className={styles.card}>
            <div
              className={css({
                padding: tokens.spacingM,
                display: 'flex',
                flexDirection: 'column',
                gap: tokens.spacing2Xs,
              })}
            >
              <Text>
                Source <strong>{sourceEnv}</strong> →{' '}
                {useIntegration ? (
                  <>
                    new integration env <strong>{integrationName}</strong> (branched off {activeEnvId})
                  </>
                ) : (
                  <>
                    target <strong>{targetEnv}</strong>
                  </>
                )}
              </Text>
              <Text>
                <strong>{selectedModels}</strong> content model{selectedModels === 1 ? '' : 's'},{' '}
                <strong>{selectedEntries}</strong> entr{selectedEntries === 1 ? 'y' : 'ies'}
                {autoAssetIds.length > 0 && (
                  <>
                    , and <strong>{autoAssetIds.length}</strong> referenced asset
                    {autoAssetIds.length === 1 ? '' : 's'} (auto)
                  </>
                )}{' '}
                to merge.
              </Text>
              <Text fontColor="gray600" fontSize="fontSizeS">
                Order of operations: content models → assets → entries. Rollback ={' '}
                {useIntegration ? 'delete the integration branch' : 'restore prior versions'}.
              </Text>
            </div>
          </div>
          {missingDepTotal > 0 && !executed && (
            <Note variant="warning">
              {missingDepTotal} selected entr{missingDepTotal === 1 ? 'y has a reference' : 'ies have references'} to
              components not in this merge — they may dangle in the target. Proceed only if that&apos;s intended.
            </Note>
          )}
          {executed ? (
            applying ? (
              <Note variant="neutral">Merging… progress is in the job pill.</Note>
            ) : result ? (
              <MergeResults
                result={result}
                onNewMerge={startOver}
                onPromote={result.branchCreated ? promoteToActive : undefined}
              />
            ) : (
              <Note variant="positive">Merge started — watch progress in the job pill.</Note>
            )
          ) : (
            selectedCount === 0 && <Note variant="neutral">Nothing selected to merge — go back to Content models.</Note>
          )}
        </Flex>
      )}

      {/* Footer nav */}
      <Flex justifyContent="space-between" alignItems="center" className={styles.footer}>
        <Button variant="secondary" isDisabled={stepIndex === 0} onClick={() => setStepIndex((i) => i - 1)}>
          Back
        </Button>
        {step !== 'confirm' ? (
          <Button
            variant="primary"
            isDisabled={stepIndex === 0 && !envValid}
            onClick={() => setStepIndex((i) => i + 1)}
          >
            Next
          </Button>
        ) : (
          <Button
            variant="positive"
            isDisabled={!envValid || selectedCount === 0 || applying || executed}
            isLoading={applying}
            onClick={runMerge}
          >
            Execute merge →
          </Button>
        )}
      </Flex>
    </Flex>
  );
};

export default EnvironmentsView;
