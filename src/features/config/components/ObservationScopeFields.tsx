import {
  Box,
  Checkbox,
  Flex,
  FormControl,
  Spinner,
  Stack,
  Switch,
  Text,
  TextInput,
  TextLink,
} from '@contentful/f36-components';
import tokens from '@contentful/f36-tokens';
import { css } from 'emotion';
import { useMemo, useState } from 'react';
import { OBSERVATION_DOMAINS } from '../constants';
import type { ObservationScope } from '../types';

export interface ContentTypeOption {
  id: string;
  name: string;
}

interface ObservationScopeFieldsProps {
  scope: ObservationScope;
  contentTypes: ContentTypeOption[];
  loadingTypes: boolean;
  onChange: (scope: ObservationScope) => void;
}

const styles = {
  listBox: css({
    marginTop: tokens.spacingXs,
    border: `1px solid ${tokens.gray300}`,
    borderRadius: tokens.borderRadiusMedium,
    padding: tokens.spacingS,
  }),
  scroll: css({
    maxHeight: 220,
    overflowY: 'auto',
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacing2Xs,
    marginTop: tokens.spacingXs,
  }),
  ctId: css({
    color: tokens.gray500,
    fontFamily: tokens.fontStackMonospace,
    fontSize: tokens.fontSizeS,
    marginLeft: tokens.spacing2Xs,
  }),
};

/** Content-type selection + observation-domain toggles. */
const ObservationScopeFields = ({ scope, contentTypes, loadingTypes, onChange }: ObservationScopeFieldsProps) => {
  const [filter, setFilter] = useState('');

  const allIds = useMemo(() => contentTypes.map((t) => t.id), [contentTypes]);
  const observeAll = scope.contentTypes === 'all';
  const selected = observeAll ? allIds : scope.contentTypes;
  const selectedSet = useMemo(() => new Set(selected), [selected]);

  const setContentTypes = (value: ObservationScope['contentTypes']) => onChange({ ...scope, contentTypes: value });

  const toggleType = (id: string, checked: boolean) => {
    const next = new Set(selectedSet);
    if (checked) next.add(id);
    else next.delete(id);
    setContentTypes([...next]);
  };

  const setDomain = (key: keyof ObservationScope['domains'], value: boolean) =>
    onChange({ ...scope, domains: { ...scope.domains, [key]: value } });

  const filtered = useMemo(
    () =>
      contentTypes.filter(
        (t) => t.name.toLowerCase().includes(filter.toLowerCase()) || t.id.toLowerCase().includes(filter.toLowerCase()),
      ),
    [contentTypes, filter],
  );

  return (
    <Stack flexDirection="column" alignItems="stretch" spacing="spacingL">
      {/* Content types */}
      <FormControl marginBottom="none">
        <FormControl.Label>Content types</FormControl.Label>
        <Switch isChecked={observeAll} onChange={(e) => setContentTypes(e.target.checked ? 'all' : allIds)}>
          Observe all content types
        </Switch>
        <FormControl.HelpText>
          {observeAll
            ? 'Strata observes every content type in the space.'
            : `Observing ${selected.length} of ${allIds.length} content types.`}
        </FormControl.HelpText>

        {!observeAll &&
          (loadingTypes ? (
            <Flex marginTop="spacingS">
              <Spinner size="small" />
            </Flex>
          ) : (
            <Box className={styles.listBox}>
              <TextInput
                size="small"
                placeholder="Filter content types…"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              />
              <Flex gap="spacingM" marginTop="spacingXs">
                <TextLink as="button" onClick={() => setContentTypes(allIds)}>
                  Select all
                </TextLink>
                <TextLink as="button" variant="secondary" onClick={() => setContentTypes([])}>
                  Clear
                </TextLink>
              </Flex>
              <div className={styles.scroll}>
                {filtered.map((t) => (
                  <Checkbox
                    key={t.id}
                    isChecked={selectedSet.has(t.id)}
                    onChange={(e) => toggleType(t.id, e.target.checked)}
                  >
                    {t.name}
                    <span className={styles.ctId}>{t.id}</span>
                  </Checkbox>
                ))}
                {filtered.length === 0 && (
                  <Text fontColor="gray500" fontSize="fontSizeS">
                    {contentTypes.length === 0
                      ? 'No content types found in this space.'
                      : 'No content types match your filter.'}
                  </Text>
                )}
              </div>
            </Box>
          ))}
      </FormControl>

      {/* Observation domains */}
      <FormControl marginBottom="none">
        <FormControl.Label>Data to observe</FormControl.Label>
        <FormControl.HelpText>Which domains Strata is allowed to observe.</FormControl.HelpText>
        <Stack flexDirection="column" alignItems="flex-start" spacing="spacingXs" marginTop="spacingXs">
          {OBSERVATION_DOMAINS.map((d) => (
            <Switch key={d.key} isChecked={scope.domains[d.key]} onChange={(e) => setDomain(d.key, e.target.checked)}>
              {d.label}
            </Switch>
          ))}
        </Stack>
      </FormControl>
    </Stack>
  );
};

export default ObservationScopeFields;
