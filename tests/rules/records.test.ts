import { expect, it } from 'vitest';
import { mapRecord } from '../../src/rules/records';

it('maps every value of a record and keeps its keys', () => {
    const lengths: Record<'short' | 'long', number> = mapRecord(
        { short: 'ab', long: 'abcdef' },
        (text, key) => text.length + key.length,
    );
    expect(lengths).toStrictEqual({ short: 7, long: 10 });
});
