import { describe, expect, it } from 'vitest';
import { afterImport, freshChoice, reread, toImport, toggled } from '../../src/ui/subsystems-import/choice';

const found = [{ sourceId: 'a' }, { sourceId: 'b' }, { sourceId: 'c' }];

describe('the import dialog choice', () => {
    it('ticks every event of a fresh read, and imports the ticked ones', () => {
        const choice = toggled(freshChoice(['a', 'b', 'c']), 'b', false);
        expect(toImport(found, choice).map(({ sourceId }) => sourceId)).toEqual(['a', 'c']);
    });

    it('after a partial failure, keeps only the failed events ticked and never re-imports the others', () => {
        const after = afterImport(freshChoice(['a', 'b', 'c']), [
            { sourceId: 'a', name: 'Alpha', ok: true },
            { sourceId: 'b', name: 'Beta', ok: false },
            { sourceId: 'c', name: 'Gamma', ok: true },
        ]);
        expect([...after.chosen]).toEqual(['b']);
        expect([...after.imported.values()]).toEqual(['Alpha', 'Gamma']);
        expect(toImport(found, after).map(({ sourceId }) => sourceId)).toEqual(['b']);
        // Ticking an imported event again does nothing.
        expect(toImport(found, toggled(after, 'a', true)).map(({ sourceId }) => sourceId)).toEqual(['b']);
    });

    it('keeps an imported event imported and unticked when the export is read again', () => {
        const after = afterImport(freshChoice(['a', 'b', 'c']), [
            { sourceId: 'a', name: 'Alpha', ok: true },
            { sourceId: 'b', name: 'Beta', ok: false },
        ]);
        const again = reread(after, ['a', 'b', 'c']);
        expect([...again.chosen]).toEqual(['b', 'c']);
        expect([...again.imported.keys()]).toEqual(['a']);
        expect(toImport(found, again).map(({ sourceId }) => sourceId)).toEqual(['b', 'c']);
    });
});
