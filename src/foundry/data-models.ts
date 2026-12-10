import { migrateCard, migrateDesign, migrateRun } from '../rules/migrations';
import { cardJsonSchema, parseCard, type ParsedCard } from '../rules/schema/card';
import { designJsonSchema, parseDesign, type ParsedDesign } from '../rules/schema/design';
import type { SchemaError } from '../rules/schema/errors';
import { parseRun, runJsonSchema, type ParsedRun } from '../rules/schema/run';
import { format } from './i18n';
import { PAGE_SUBTYPES, PAGE_TYPES, type PageSubtype } from './page-types';
import { schemaErrorMessage } from './schema-messages';
import { storedFieldKinds } from './stored-fields';

// The data models only store `system` and hand validation and migration to the rules, which hold the one schema of
// each page. Their Foundry fields are derived from the JSON Schema the rules publish.
function fieldsOf(jsonSchema: Record<string, unknown>): Record<string, foundry.data.fields.DataField> {
    const { ObjectField, AnyField } = foundry.data.fields;
    return Object.fromEntries(
        Object.entries(storedFieldKinds(jsonSchema)).map(([key, kind]) => [
            key,
            kind === 'object' ? new ObjectField({ required: false, nullable: true }) : new AnyField(),
        ]),
    );
}

function isData(value: unknown): value is FoundryData {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * The rules migrations leave alone anything that is not an older version, so they are safe on the partial update
 * data Foundry also passes through `migrateData` (`client/data/client-backend.mjs:214`).
 */
function migrated(source: FoundryData, migrate: (raw: unknown) => unknown): FoundryData {
    const result = migrate(source);
    return isData(result) ? result : source;
}

function rejectInvalid(subtype: PageSubtype, parsed: { ok: true } | { ok: false; errors: SchemaError[] }): void {
    if (parsed.ok) return;
    const errors = parsed.errors.map(schemaErrorMessage).join('; ');
    throw new Error(format('Errors.InvalidPage', { type: PAGE_TYPES[subtype], errors }));
}

/**
 * The design page. A design that does not validate is still stored and loaded, so that its journal stays in the
 * world and the design sheet can list what is wrong with it: Foundry would otherwise drop the page from the journal
 * with nothing but a console error (`common/abstract/embedded-collection.mjs`, `_handleInvalidDocument`).
 */
export class DesignPageModel extends foundry.abstract.TypeDataModel {
    static override defineSchema() {
        return fieldsOf(designJsonSchema());
    }

    static override migrateData(source: FoundryData): FoundryData {
        return migrated(source, migrateDesign);
    }

    /** Parsed on every read: Foundry updates the stored source in place, so a cached copy could go stale. */
    get parsed(): ParsedDesign {
        return parseDesign(this.toObject());
    }
}

/** The run page: its settings and its event log. Only this module writes it, so invalid data is refused. */
export class RunPageModel extends foundry.abstract.TypeDataModel {
    static override defineSchema() {
        return fieldsOf(runJsonSchema());
    }

    static override migrateData(source: FoundryData): FoundryData {
        return migrated(source, migrateRun);
    }

    static override validateJoint(data: FoundryData): void {
        rejectInvalid('run', parseRun(data));
    }

    get parsed(): ParsedRun {
        return parseRun(this.toObject());
    }
}

/** A player card: the kind and id of the design element it shows. */
export class CardPageModel extends foundry.abstract.TypeDataModel {
    static override defineSchema() {
        return fieldsOf(cardJsonSchema());
    }

    static override migrateData(source: FoundryData): FoundryData {
        return migrated(source, migrateCard);
    }

    static override validateJoint(data: FoundryData): void {
        rejectInvalid('card', parseCard(data));
    }

    get parsed(): ParsedCard {
        return parseCard(this.toObject());
    }
}

const PAGE_MODELS: Record<PageSubtype, typeof foundry.abstract.TypeDataModel> = {
    design: DesignPageModel,
    run: RunPageModel,
    card: CardPageModel,
};

/** Registers the data models. Foundry reads them from `CONFIG` (`common/data/fields.mjs`, getModelForType). */
export function registerDataModels(): void {
    for (const subtype of PAGE_SUBTYPES) CONFIG.JournalEntryPage.dataModels[PAGE_TYPES[subtype]] = PAGE_MODELS[subtype];
}
