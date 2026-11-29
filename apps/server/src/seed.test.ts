import { describe, expect, it } from 'vitest';
import { createDatabase } from './db/client.js';
import { getDoneEntries, getStaleItems, searchItems } from './db/repository.js';
import { seedDemo } from './seed.js';

describe('demo seed', () => {
  it('produces a chosen-week digest and a correct stale list', () => {
    const handle = createDatabase(':memory:');

    try {
      const now = new Date('2026-11-29T12:00:00.000Z');
      const result = seedDemo(handle.db, now);

      expect(result).toEqual({ projectsCreated: 2, itemsSeeded: 10 });

      const digest = getDoneEntries(
        handle.db,
        new Date('2026-11-23T00:00:00.000Z').toISOString(),
        new Date('2026-11-30T00:00:00.000Z').toISOString(),
      );
      expect(digest.map((entry) => entry.title).sort()).toEqual([
        'Draft launch outline',
        'Send review notes',
      ]);

      const stale = getStaleItems(handle.db, 14, now.toISOString()).map((item) => item.title);
      expect(stale.sort()).toEqual([
        'Chase invoice',
        'Compare analytics tools',
        'Refresh onboarding copy',
      ]);

      expect(searchItems(handle.db, 'append-only').map((item) => item.title)).toEqual([
        'Decision: keep the log append-only',
      ]);

      expect(seedDemo(handle.db, now)).toEqual({ projectsCreated: 0, itemsSeeded: 0 });
    } finally {
      handle.close();
    }
  });
});
