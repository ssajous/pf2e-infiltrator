/** Stored data of any schema version, before validation. */
type VersionedData = Record<string, unknown>;

/** Rewrites data of one schema version into the shape of the next. The runner stamps the new version. */
export type Migration = (older: VersionedData) => VersionedData;

const FIRST_SCHEMA_VERSION = 1;

/** The version a list of migrations ends at: `migrations[0]` upgrades version 1, `migrations[1]` version 2. */
function currentSchemaVersion(migrations: readonly Migration[]): number {
    return FIRST_SCHEMA_VERSION + migrations.length;
}

function hasOlderSchemaVersion(raw: unknown, current: number): raw is VersionedData {
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return false;
    const version = (raw as VersionedData).schemaVersion;
    return Number.isInteger(version) && (version as number) >= FIRST_SCHEMA_VERSION && (version as number) < current;
}

/**
 * Brings stored data up to the version the migrations end at. Anything that is not an older version of the data is
 * returned as it is, so that validation reports what is wrong with it.
 */
export function runMigrations(raw: unknown, migrations: readonly Migration[]): unknown {
    if (!hasOlderSchemaVersion(raw, currentSchemaVersion(migrations))) return raw;
    const firstPending = (raw.schemaVersion as number) - FIRST_SCHEMA_VERSION;
    return migrations
        .slice(firstPending)
        .reduce<VersionedData>(
            (data, migrate) => ({ ...migrate(data), schemaVersion: (data.schemaVersion as number) + 1 }),
            raw,
        );
}

/** In version order. Appending a migration is what bumps the design's schema version. */
const DESIGN_MIGRATIONS: readonly Migration[] = [];

export const DESIGN_SCHEMA_VERSION = currentSchemaVersion(DESIGN_MIGRATIONS);

export function migrateDesign(raw: unknown): unknown {
    return runMigrations(raw, DESIGN_MIGRATIONS);
}

/** In version order. Appending a migration is what bumps the run's schema version. */
const RUN_MIGRATIONS: readonly Migration[] = [
    // Version 2 adds the improvised check events. Nothing stored changes shape, so this only raises the version, and
    // only in memory: appending an event writes its `system.log.<id>` and at most `system.hasActed` (`appendEvent`),
    // so a run stored at version 1 keeps that version. An earlier module refuses a run started at version 2 by its
    // version, and one started earlier only once it holds an improvised event, whose kind its event schema does not
    // know.
    (run) => run,
];

export const RUN_SCHEMA_VERSION = currentSchemaVersion(RUN_MIGRATIONS);

export function migrateRun(raw: unknown): unknown {
    return runMigrations(raw, RUN_MIGRATIONS);
}

/** In version order. Appending a migration is what bumps the card's schema version. */
const CARD_MIGRATIONS: readonly Migration[] = [];

export const CARD_SCHEMA_VERSION = currentSchemaVersion(CARD_MIGRATIONS);

export function migrateCard(raw: unknown): unknown {
    return runMigrations(raw, CARD_MIGRATIONS);
}
