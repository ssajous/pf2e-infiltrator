import { describe, expect, it } from 'vitest';
import { readDesignFile } from '../../src/foundry/journal-export';

const DESIGN_PAGE = 'pf2e-infiltrator.design';
const names = { journal: 'New design', page: 'Design', designPageType: DESIGN_PAGE };
const read = (file: unknown) => readDesignFile(JSON.stringify(file), names);

describe('reading a design file', () => {
    it('refuses text that is not JSON', () => {
        expect(readDesignFile('{', names)).toEqual({ ok: false, problem: 'notJson' });
        expect(readDesignFile('', names)).toEqual({ ok: false, problem: 'notJson' });
    });

    it('refuses JSON that is not a design file', () => {
        const notDesignFiles = [
            [],
            null,
            'x',
            42,
            {},
            { pages: 'x' },
            { pages: [null, 'page'] },
            { name: 'A', pages: [{ name: 'Notes', type: 'text' }] },
        ];
        for (const file of notDesignFiles) expect(read(file)).toEqual({ ok: false, problem: 'notDesignFile' });
    });

    it('names a journal and a page that have none', () => {
        expect(read({ pages: [{ type: DESIGN_PAGE, system: { round: '1 minute' } }] })).toEqual({
            ok: true,
            journal: {
                name: 'New design',
                pages: [{ name: 'Design', type: DESIGN_PAGE, system: { round: '1 minute' } }],
            },
        });
    });

    it('passes an exported journal on as it is, even when its design breaks the schema', () => {
        const file = {
            name: 'Heist',
            _stats: { coreVersion: '14.371' },
            flags: { other: { kept: true } },
            pages: [{ name: 'Plan', type: DESIGN_PAGE, system: { schemaVersion: 'wrong' } }],
        };
        expect(read(file)).toEqual({ ok: true, journal: file });
    });
});
