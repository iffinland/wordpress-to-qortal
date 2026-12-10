import { describe, expect, it } from 'vitest';
import { IPC } from '../src/shared/channels.js';
import { validateIpcPayload } from '../src/shared/validation.js';
import { parseExcludedIds } from '../src/renderer/components/Wizard.js';

describe('owner-excluded WordPress ids', () => {
  it('parses only numeric ids from the owner entry', () => {
    expect(parseExcludedIds('9509')).toEqual(['9509']);
    expect(parseExcludedIds(' 9509, 12  9509 login ')).toEqual(['9509', '12']);
    expect(parseExcludedIds('')).toEqual([]);
  });

  it('passes numeric exclusions to the planner and rejects anything else', () => {
    const valid = validateIpcPayload(IPC.planCreate, { projectId: 'prj_abcd', filters: { contentTypes: ['page'], excludeSourceIds: ['9509'] } }) as any;
    expect(valid.filters.excludeSourceIds).toEqual(['9509']);
    expect(() => validateIpcPayload(IPC.planCreate, { projectId: 'prj_abcd', filters: { excludeSourceIds: ['../9509'] } })).toThrow(/excludeSourceIds/);
  });

  it('forwards the exclusion as a source query on discovery', () => {
    const valid = validateIpcPayload(IPC.sourceDiscover, { projectId: 'prj_abcd', mode: 'full', query: { exclude: '9509' } }) as any;
    expect(valid.query).toEqual({ exclude: '9509' });
  });
});
