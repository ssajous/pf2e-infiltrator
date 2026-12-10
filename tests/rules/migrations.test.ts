import { describe, expect, it } from 'vitest';
import {
    CARD_SCHEMA_VERSION,
    DESIGN_SCHEMA_VERSION,
    type Migration,
    migrateCard,
    migrateDesign,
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
