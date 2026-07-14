/**
 * The CLI command tree — Contentful-CLI-shaped, but every executable leaf maps
 * onto an existing Strata `CommandDef` (see `mapsTo`). It doubles as the
 * autocomplete surface (F10.2) and the resolution grammar (F10.3). Backend-gated
 * verbs (env/webhook) are present for discoverability but resolve to
 * `unsupported` until the companion backend lands. Extend by adding data here —
 * no new execution path.
 */
import type { CliNode } from './types';

const depthFlag = {
  name: 'depth',
  summary: 'direct referrers only, or all transitive dependents',
  values: ['direct', 'transitive'],
};

export const CLI_GRAMMAR: CliNode[] = [
  {
    name: 'entry',
    summary: 'operate on entries',
    children: [
      {
        name: 'refs',
        summary: 'list entries referencing an entry',
        args: [{ name: '<id>', source: 'entry', summary: 'target entry' }],
        mapsTo: { commandId: 'list-referencing', scopeFrom: 'entryArg' },
      },
      {
        name: 'open',
        summary: 'open an entry in Contentful',
        args: [{ name: '<id>', source: 'entry' }],
        mapsTo: { commandId: 'goto-entry', scopeFrom: 'entryArg' },
      },
      {
        name: 'graph',
        summary: 'open the reference graph focused on an entry',
        args: [{ name: '<id>', source: 'entry' }],
        mapsTo: { commandId: 'show-graph', scopeFrom: 'entryArg' },
      },
      {
        name: 'unpublish',
        summary: 'unpublish one or more entries (destructive)',
        args: [{ name: '<id...>', source: 'entry', variadic: true }],
        mapsTo: { commandId: 'unpublish-selection', selectionFrom: 'entryArgs' },
      },
      {
        name: 'publish',
        summary: 'publish one or more entries (makes them live)',
        args: [{ name: '<id...>', source: 'entry', variadic: true }],
        mapsTo: { commandId: 'publish-selection', selectionFrom: 'entryArgs' },
      },
      {
        name: 'archive',
        summary: 'archive one or more entries (destructive; hidden from delivery)',
        args: [{ name: '<id...>', source: 'entry', variadic: true }],
        mapsTo: { commandId: 'archive-selection', selectionFrom: 'entryArgs' },
      },
      {
        name: 'list',
        summary: 'query entries by type / links-to / status',
        flags: [
          { name: 'type', summary: 'content type id' },
          { name: 'links-to', summary: 'entries linking to this entry id' },
          { name: 'status', summary: 'published | unpublished', values: ['published', 'unpublished'] },
        ],
        mapsTo: {
          commandId: 'list-entries',
          scopeFrom: 'space',
          params: { type: 'type', 'links-to': 'linksTo', status: 'status' },
        },
      },
      {
        name: 'unpublish-referrers',
        summary: 'unpublish entries that link to an entry (destructive)',
        args: [{ name: '<id>', source: 'entry' }],
        flags: [depthFlag],
        mapsTo: { commandId: 'bulk-unpublish', scopeFrom: 'entryArg', params: { depth: 'depth' } },
      },
    ],
  },
  {
    name: 'type',
    summary: 'operate on content types',
    children: [
      {
        name: 'new',
        summary: 'create a new entry of a content type',
        args: [{ name: '<id>', source: 'contentType' }],
        mapsTo: { commandId: 'new-entry', scopeFrom: 'contentTypeArg' },
      },
    ],
  },
  {
    name: 'graph',
    summary: 'open the whole-space reference graph',
    mapsTo: { commandId: 'open-graph', scopeFrom: 'space' },
  },
  {
    name: 'env',
    summary: 'environments (needs backend)',
    children: [
      {
        name: 'diff',
        summary: 'diff two environments',
        unsupported: 'Environment diff needs multi-environment access (backend).',
      },
      {
        name: 'list',
        summary: 'list environments',
        unsupported: 'Listing environments needs multi-environment access (backend).',
      },
    ],
  },
  {
    name: 'webhook',
    summary: 'webhooks (needs backend)',
    children: [
      { name: 'retry', summary: 'retry failing webhooks', unsupported: 'Webhook access needs the secure backend.' },
      { name: 'list', summary: 'list webhooks', unsupported: 'Webhook access needs the secure backend.' },
    ],
  },
  {
    name: 'help',
    summary: 'list commands, or help on one',
    args: [{ name: '[topic]', source: 'none' }],
  },
];
