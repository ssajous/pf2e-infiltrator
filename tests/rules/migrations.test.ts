import { describe, expect, it } from 'vitest';
import { parseRun } from '../../src/rules/schema/run';
import {
    CARD_SCHEMA_VERSION,
    DESIGN_SCHEMA_VERSION,
    RUN_SCHEMA_VERSION,
    type Migration,
    migrateCard,
    migrateDesign,
    migrateRun,
    runMigrations,
} from '../../src/rules/migrations';

describe('runMigrations', () => {
    const renameTitle: Migration = (raw) => ({ ...raw, name: raw.title, steps: [...(raw.steps as string[]), 'one'] });
    const addTags: Migration = (raw) => ({ ...raw, tags: [raw.name], steps: [...(raw.steps as string[]), 'two'] });
    const migrations = [renameTitle, addTags];

    it('runs every migration from an older version, in order', () => {
        const migrated = runMigrations({ schemaVersion: 1, title: 'Old', steps: [] }, migrations);
        expect(migrated).toMatchObject({ schemaVersion: 3, name: 'Old', tags: ['Old'], steps: ['one', 'two'] });
    });

    it('runs only the migrations a newer version still needs', () => {
        const migrated = runMigrations({ schemaVersion: 2, name: 'Mid', steps: [] }, migrations);
        expect(migrated).toMatchObject({ schemaVersion: 3, tags: ['Mid'], steps: ['two'] });
    });

    it('leaves the current version untouched', () => {
        const current = { schemaVersion: 3, name: 'New' };
        expect(runMigrations(current, migrations)).toBe(current);
    });

    it('does not mutate what it is given', () => {
        const old = { schemaVersion: 1, title: 'Old', steps: [] };
        runMigrations(old, migrations);
        expect(old).toEqual({ schemaVersion: 1, title: 'Old', steps: [] });
    });

    it.each([
        ['a newer version', { schemaVersion: 9 }],
        ['no version', { name: 'x' }],
        ['a version that is not a whole number', { schemaVersion: 1.5 }],
        ['a version below 1', { schemaVersion: 0 }],
        ['an array', [1]],
        ['null', null],
        ['a string', 'design'],
    ])('returns %s as it is, for validation to report', (_label, raw) => {
        expect(runMigrations(raw, migrations)).toBe(raw);
    });
});

describe('migrateDesign', () => {
    it('is the identity while version 1 is the only version', () => {
        const raw = { schemaVersion: 1, round: '10 minutes' };
        expect(DESIGN_SCHEMA_VERSION).toBe(1);
        expect(migrateDesign(raw)).toBe(raw);
    });
});

describe('migrateCard', () => {
    it('is the identity while version 1 is the only version', () => {
        const raw = { schemaVersion: 1, kind: 'obstacle', id: 'wharf-door' };
        expect(CARD_SCHEMA_VERSION).toBe(1);
        expect(migrateCard(raw)).toBe(raw);
    });

    it('leaves partial update data without a version alone', () => {
        const partial = { id: 'wharf-door' };
        expect(migrateCard(partial)).toBe(partial);
    });
});

describe('migrateRun', () => {
    it('a version 1 run migrates to version 2 unchanged', () => {
        const raw = { schemaVersion: 1, designId: 'journal1', log: {} };
        expect(RUN_SCHEMA_VERSION).toBe(2);
        expect(migrateRun(raw)).toEqual({ ...raw, schemaVersion: 2 });
        expect(parseRun(migrateRun(raw)).ok).toBe(true);
    });

    it('a run holding improvised events parses', () => {
        const stamp = { id: 'e1', seq: 1, time: 1000, user: 'gm', undone: false };
        const log = {
            e1: { ...stamp, kind: 'improvisedCheck', check: 'c1', name: 'Charm', effects: undefined },
            e2: { ...stamp, id: 'e2', seq: 2, kind: 'improvisedResult', check: 'c1', degree: 'success' },
            e3: { ...stamp, id: 'e3', seq: 3, kind: 'improvisedCheckRemoved', check: 'c1' },
        };
        const parsed = parseRun({ schemaVersion: 2, designId: 'journal1', log });
        expect(parsed.ok && parsed.run.log.e1).toMatchObject({ effects: { success: { ip: 1, ap: 0 } } });
    });
});
