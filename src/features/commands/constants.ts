import type { CommandMode } from './types';

/** Prefix-mode legend rendered in the palette footer. */
export const MODE_LEGEND: { sigil: CommandMode; label: string }[] = [
  { sigil: '>', label: 'commands' },
  { sigil: '@', label: 'entries' },
  { sigil: '#', label: 'content types' },
  { sigil: '$', label: 'environments' },
  { sigil: '!', label: 'jobs' },
  { sigil: '?', label: 'help' },
];

export const MODE_NAMES: Record<CommandMode, string> = {
  '>': 'command mode',
  '@': 'entry mode',
  '#': 'content type mode',
  $: 'environment mode',
  '!': 'job mode',
  '?': 'help mode',
};

export const VALID_MODES: CommandMode[] = ['>', '@', '#', '$', '!', '?'];
