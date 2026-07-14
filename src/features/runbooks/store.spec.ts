import { beforeEach, describe, expect, it } from 'vitest';
import { addCell, createRunbook, deleteRunbook, getRunbook, listRunbooks, removeCell, renameRunbook } from './store';
import { describeInvocation } from './describe';
import type { CommandInvocation } from '../commands';

const inv: CommandInvocation = {
  commandId: 'unpublish-selection',
  scope: { type: 'space' },
  selection: ['e1', 'e2'],
};

describe('runbook store', () => {
  beforeEach(() => localStorage.clear());

  it('creates, lists, and reads back runbooks (newest first)', () => {
    const a = createRunbook('Cleanup');
    const b = createRunbook('Migration');
    expect(listRunbooks().map((r) => r.id)).toEqual([b.id, a.id]);
    expect(getRunbook(a.id)?.name).toBe('Cleanup');
  });

  it('appends cells and returns the created cell with an id', () => {
    const rb = createRunbook('Cleanup');
    const cell = addCell(rb.id, { title: 'Unpublish selection', invocation: inv, destructive: true });
    expect(cell?.id).toBeTruthy();
    expect(getRunbook(rb.id)?.cells).toHaveLength(1);
    expect(getRunbook(rb.id)?.cells[0].invocation.selection).toEqual(['e1', 'e2']);
  });

  it('addCell to a missing runbook is a no-op returning undefined', () => {
    expect(addCell('nope', { title: 't', invocation: inv })).toBeUndefined();
  });

  it('removes cells and deletes runbooks', () => {
    const rb = createRunbook('Cleanup');
    const cell = addCell(rb.id, { title: 't', invocation: inv })!;
    removeCell(rb.id, cell.id);
    expect(getRunbook(rb.id)?.cells).toHaveLength(0);
    deleteRunbook(rb.id);
    expect(getRunbook(rb.id)).toBeUndefined();
  });

  it('renames a runbook, ignoring blank names', () => {
    const rb = createRunbook('Cleanup');
    renameRunbook(rb.id, 'Nightly cleanup');
    expect(getRunbook(rb.id)?.name).toBe('Nightly cleanup');
    renameRunbook(rb.id, '   ');
    expect(getRunbook(rb.id)?.name).toBe('Nightly cleanup');
  });
});

describe('describeInvocation', () => {
  it('renders scope, selection, and params compactly', () => {
    expect(describeInvocation(inv)).toBe('unpublish-selection [e1, e2]');
    expect(
      describeInvocation({
        commandId: 'bulk-unpublish',
        scope: { type: 'entry', id: 'e1' },
        params: { depth: 'transitive' },
      }),
    ).toBe('bulk-unpublish @e1 --depth=transitive');
  });
});
