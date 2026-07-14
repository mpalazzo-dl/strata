/**
 * Palette search — resolves a `{mode, query, scope}` into ranked results over
 * the live space. Front-end-agnostic: the palette uses it now; the CLI console
 * (Phase 10) and the agent (Phase 9) will resolve intents through the same
 * function, then run selections through the same dry-run/execute runner.
 */
import type { StrataDataClient } from '../data';
import { fuzzyFilter } from './fuzzy';
import { getHistory } from './history';
import { listCommandItems } from './registry';
import type { CommandMode, CommandScope } from './types';

export type PaletteResultKind = 'command' | 'entry' | 'contentType' | 'help' | 'job' | 'info';

export interface PaletteResult {
  id: string;
  kind: PaletteResultKind;
  icon: string;
  title: string;
  description?: string;
  meta?: string;
  keys?: string[];
  destructive?: boolean;
  disabled?: boolean;
  // action payloads
  commandId?: string;
  entryId?: string;
  entryTitle?: string;
  contentTypeId?: string;
}

export interface PaletteQuery {
  mode: CommandMode;
  query: string;
  scope: CommandScope;
}

export async function searchPalette(q: PaletteQuery, data: StrataDataClient): Promise<PaletteResult[]> {
  switch (q.mode) {
    case '>':
    case '?': {
      // Commands for the mode+scope, fuzzy-ranked by title.
      const items = listCommandItems({ mode: q.mode, query: '', scope: q.scope });
      return fuzzyFilter(q.query, items, (c) => c.title).map((c) => ({
        id: c.id,
        kind: q.mode === '?' ? 'help' : 'command',
        icon: c.icon,
        title: c.title,
        description: c.description,
        meta: c.meta,
        keys: c.keys,
        destructive: c.destructive,
        disabled: c.disabled,
        commandId: c.id,
      }));
    }

    case '@': {
      const entries = await data.getEntries();
      // A content-type scope narrows the entry search to that type.
      const typeFilter = q.scope.type === 'contentType' ? q.scope.id : undefined;
      const scoped = typeFilter ? entries.filter((e) => e.contentTypeId === typeFilter) : entries;
      return fuzzyFilter(q.query, scoped, (e) => `${e.title} ${e.contentTypeId}`).map((e) => ({
        id: `entry:${e.id}`,
        kind: 'entry',
        icon: '▤',
        title: e.title,
        description: e.contentTypeId,
        meta: e.published ? 'published' : 'draft',
        entryId: e.id,
        entryTitle: e.title,
      }));
    }

    case '#': {
      const contentTypes = await data.getContentTypes();
      return fuzzyFilter(q.query, contentTypes, (c) => c.name).map((c) => ({
        id: `ct:${c.id}`,
        kind: 'contentType',
        icon: '#',
        title: c.name,
        description: c.id,
        meta: `${c.fieldCount} fields`,
        contentTypeId: c.id,
      }));
    }

    case '$':
      return [
        {
          id: 'env:current',
          kind: 'info',
          icon: '⇄',
          title: 'Current environment',
          description: 'switching environments needs multi-env access (backend)',
          disabled: true,
        },
      ];

    case '!':
      return getHistory()
        .slice(0, 20)
        .map((r) => ({
          id: r.id,
          kind: 'job',
          icon: r.outcome === 'error' ? '✕' : r.kind === 'dry-run' ? '◎' : '⟳',
          title: r.title,
          description: r.detail,
          meta: r.kind,
          disabled: true,
        }));

    default:
      return [];
  }
}
