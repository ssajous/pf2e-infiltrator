// Hand-written declarations for the parts of Foundry VTT 14 (build 371) this module uses, and nothing more. There is
// no maintained type package for v14. Each declaration follows the source file named beside it, relative to the
// Foundry app root. Add to these only what module code calls.

/** Plain JSON-like data, such as a document's source. */
type FoundryData = Record<string, unknown>;

/** `common/constants.mjs`, DOCUMENT_OWNERSHIP_LEVELS. */
type OwnershipLevel = -1 | 0 | 1 | 2 | 3;

/** `client/applications/_types.mjs`, ApplicationClickAction. `this` is the application. */
type ApplicationClickAction = (this: never, event: PointerEvent, target: HTMLElement) => unknown;

/** `client/applications/_types.mjs`, ApplicationConfiguration, every field optional as subclasses give it. */
interface ApplicationOptions {
    id?: string;
    classes?: string[];
    tag?: string;
    window?: {
        frame?: boolean;
        positioned?: boolean;
        title?: string;
        icon?: string | false;
        minimizable?: boolean;
        resizable?: boolean;
        contentClasses?: string[];
    };
    actions?: Record<string, ApplicationClickAction>;
    position?: { width?: number | 'auto'; height?: number | 'auto'; top?: number; left?: number };
    form?: { submitOnChange?: boolean; closeOnSubmit?: boolean };
}

/** `client/applications/_types.mjs`, ApplicationRenderOptions. */
interface ApplicationRenderOptions {
    force?: boolean;
    parts?: string[];
    isFirstRender?: boolean;
}

/** The context a template renders with. */
type ApplicationRenderContext = Record<string, unknown>;

/** `client/applications/api/handlebars-application.mjs`, HandlebarsTemplatePart. */
interface HandlebarsTemplatePart {
    template: string;
    /** Partials the part uses, loaded with it. */
    templates?: string[];
    root?: boolean;
    classes?: string[];
    scrollable?: string[];
}

/** An application built with `HandlebarsApplicationMixin(ApplicationV2)`. */
interface HandlebarsApplication extends foundry.applications.api.ApplicationV2 {
    _preparePartContext(
        partId: string,
        context: ApplicationRenderContext,
        options: ApplicationRenderOptions,
    ): Promise<ApplicationRenderContext>;
}

interface HandlebarsApplicationClass {
    new (options?: ApplicationOptions): HandlebarsApplication;
    DEFAULT_OPTIONS: ApplicationOptions;
    PARTS: Record<string, HandlebarsTemplatePart>;
}

/** `client/applications/_types.mjs`, ApplicationHeaderControlsEntry. */
interface ApplicationHeaderControl {
    action: string;
    icon: string;
    label: string;
    onClick?: (event: PointerEvent) => unknown;
    visible?: boolean;
}

/** `client/applications/api/dialog.mjs`, DialogV2Button. */
interface DialogButton {
    action: string;
    label: string;
    icon?: string;
    default?: boolean;
}

/** `client/helpers/client-settings.mjs`, SettingConfig. */
interface SettingConfig {
    name?: string;
    hint?: string;
    scope: 'world' | 'client' | 'user';
    config: boolean;
    type: StringConstructor | BooleanConstructor | NumberConstructor;
    default: string | boolean | number;
    onChange?: (value: unknown) => void;
}

/** What `Hooks` passes to the handlers this module registers, by hook name. */
interface HookEvents {
    init: () => void;
    setup: () => void;
    ready: () => void;
    /** `client/data/client-backend.mjs`, #handleUpdateDocuments. */
    updateJournalEntry: (entry: foundry.documents.JournalEntry, changed: FoundryData) => void;
    updateJournalEntryPage: (page: foundry.documents.JournalEntryPage, changed: FoundryData) => void;
    createJournalEntryPage: (page: foundry.documents.JournalEntryPage) => void;
    deleteJournalEntryPage: (page: foundry.documents.JournalEntryPage) => void;
    updateActor: (actor: foundry.documents.Actor, changed: FoundryData) => void;
    createSetting: (setting: foundry.documents.Setting) => void;
    updateSetting: (setting: foundry.documents.Setting) => void;
    /** `client/applications/api/application.mjs:760`, called once per class in the chain. */
    getHeaderControlsJournalEntrySheet: (
        app: foundry.applications.sheets.journal.JournalEntrySheet,
        controls: ApplicationHeaderControl[],
    ) => void;
}

/** `client/helpers/hooks.mjs`. */
declare const Hooks: {
    once<Name extends keyof HookEvents>(name: Name, handler: HookEvents[Name]): number;
    on<Name extends keyof HookEvents>(name: Name, handler: HookEvents[Name]): number;
};

/** `common/data/operators.mjs`, ForcedReplacement.create, exposed as a global in `client/client.mjs:81`. */
declare function _replace<Value>(value: Value): Value;

declare const CONST: {
    DOCUMENT_OWNERSHIP_LEVELS: { INHERIT: -1; NONE: 0; LIMITED: 1; OBSERVER: 2; OWNER: 3 };
};

declare const CONFIG: {
    JournalEntryPage: { dataModels: Record<string, typeof foundry.abstract.TypeDataModel> };
    /** The pf2e system's configuration (`src/scripts/config/index.ts` in pf2e 8.7.0). */
    PF2E: Pf2eConfig;
};

declare const ui: {
    notifications: {
        info(message: string): void;
        warn(message: string): void;
        error(message: string): void;
    };
};

declare const game: {
    /** `game.version`, for example "14.371". */
    version: string;
    user: foundry.documents.User;
    users: foundry.utils.Collection<foundry.documents.User>;
    i18n: {
        localize(key: string): string;
        format(key: string, data: Record<string, string | number>): string;
    };
    settings: {
        register(namespace: string, key: string, config: SettingConfig): void;
        get(namespace: string, key: string): unknown;
        set(namespace: string, key: string, value: unknown): Promise<unknown>;
    };
    journal: foundry.utils.Collection<foundry.documents.JournalEntry>;
    actors: foundry.utils.Collection<foundry.documents.Actor> & {
        /** pf2e 8.7.0, `src/module/collection/actors.ts`: the active party, else the first party, else null. */
        party: Pf2ePartyActor | null;
    };
    /** The pf2e system's API (`src/scripts/set-game-pf2e.ts` in pf2e 8.7.0). */
    pf2e: Pf2eGame;
};

declare namespace foundry {
    namespace utils {
        /** `common/utils/collection.mjs`. */
        class Collection<Value> extends Map<string, Value> {
            get contents(): Value[];
            find(predicate: (value: Value) => boolean): Value | undefined;
            filter(predicate: (value: Value) => boolean): Value[];
            some(predicate: (value: Value) => boolean): boolean;
        }
        /** `common/utils/helpers.mjs`: a random 16-character alphanumeric id. */
        function randomID(length?: number): string;
    }

    namespace data.fields {
        /** `common/data/fields.mjs`, DataFieldOptions. */
        interface DataFieldOptions {
            required?: boolean;
            nullable?: boolean;
        }
        class DataField {
            constructor(options?: DataFieldOptions);
        }
        /** `common/data/fields.mjs:1947`. Partial updates merge into it key by key. */
        class ObjectField extends DataField {}
        /** `common/data/fields.mjs:4028`. Accepts any value; an update replaces it whole. */
        class AnyField extends DataField {}
    }

    namespace abstract {
        /** `common/abstract/data.mjs`. */
        class DataModel {
            constructor(data?: FoundryData, options?: FoundryData);
            /** A deep copy of the source data. */
            toObject(source?: boolean): FoundryData;
            static defineSchema(): Record<string, foundry.data.fields.DataField>;
            /** Must return the migrated source. It also receives partial update data. */
            static migrateData(source: FoundryData, options?: unknown): FoundryData;
            /** Throws to reject the data. */
            static validateJoint(data: FoundryData): void;
        }
        /** `common/abstract/type-data.mjs`. */
        class TypeDataModel extends DataModel {}
    }

    namespace documents {
        /** `common/abstract/document.mjs` and `client/documents/abstract/client-document.mjs`. */
        class ClientDocument {
            readonly id: string;
            readonly uuid: string;
            readonly name: string;
            readonly isOwner: boolean;
            ownership: Record<string, OwnershipLevel>;
            testUserPermission(user: User, permission: keyof typeof CONST.DOCUMENT_OWNERSHIP_LEVELS): boolean;
            update(data: FoundryData): Promise<this | undefined>;
        }

        class JournalEntry extends ClientDocument {
            static get implementation(): typeof JournalEntry;
            static create(data: FoundryData): Promise<JournalEntry | undefined>;
            readonly folder: { id: string } | null;
            readonly pages: foundry.utils.Collection<JournalEntryPage>;
            readonly sheet: foundry.applications.api.ApplicationV2;
            createEmbeddedDocuments(embeddedName: 'JournalEntryPage', data: FoundryData[]): Promise<JournalEntryPage[]>;
            importFromJSON(json: string): Promise<JournalEntry>;
        }

        class JournalEntryPage extends ClientDocument {
            readonly type: string;
            /** A data model instance for module sub-types. Narrow with `instanceof`. */
            readonly system: unknown;
            readonly parent: JournalEntry | null;
        }

        class User extends ClientDocument {
            readonly isGM: boolean;
            readonly character: Actor | null;
        }

        /** pf2e's ActorPF2e (`src/module/actor/base.ts` in pf2e 8.7.0), as far as this module reads it. */
        class Actor extends ClientDocument {
            readonly type: string;
            readonly level: number;
            /** pf2e: skills by statistic slug, Lores included (`src/module/actor/creature/document.ts`). */
            readonly skills?: Record<string, unknown>;
            isOfType(type: 'character'): boolean;
            isOfType(type: 'party'): this is Pf2ePartyActor;
        }

        class Setting extends ClientDocument {
            readonly key: string;
        }

        namespace collections {
            /** `client/documents/collections/journal.mjs`. */
            class Journal {
                /** Shows the entry or page to the players who can observe it, and opens it on the caller's client. */
                static show(
                    doc: JournalEntry | JournalEntryPage,
                    options?: { force?: boolean; users?: string[] },
                ): Promise<JournalEntry | JournalEntryPage>;
            }
        }
    }

    namespace applications {
        namespace api {
            /** `client/applications/api/application.mjs`. */
            class ApplicationV2 {
                static DEFAULT_OPTIONS: ApplicationOptions;
                constructor(options?: ApplicationOptions);
                readonly id: string;
                readonly rendered: boolean;
                readonly element: HTMLElement;
                render(options?: ApplicationRenderOptions): Promise<this>;
                close(): Promise<this>;
                _prepareContext(options: ApplicationRenderOptions): Promise<ApplicationRenderContext>;
                _onClose(options: object): void;
            }

            /** `client/applications/api/handlebars-application.mjs`. */
            function HandlebarsApplicationMixin(base: typeof ApplicationV2): HandlebarsApplicationClass;

            /** `client/applications/api/document-sheet.mjs`. */
            class DocumentSheetV2 extends ApplicationV2 {
                readonly isEditable: boolean;
            }

            /** `client/applications/api/dialog.mjs`. */
            class DialogV2 {
                /** Resolves to the action of the button pressed, or null if the dialog was closed. */
                static wait(config: {
                    window: { title: string };
                    content?: string;
                    buttons: DialogButton[];
                }): Promise<string | null>;
            }
        }

        namespace sheets.journal {
            /** `client/applications/sheets/journal/journal-entry-page-hbs-sheet.mjs`. */
            class JournalEntryPageHandlebarsSheet extends api.DocumentSheetV2 {
                static EDIT_PARTS: Record<string, HandlebarsTemplatePart>;
                static VIEW_PARTS: Record<string, HandlebarsTemplatePart>;
                readonly page: foundry.documents.JournalEntryPage;
                readonly isView: boolean;
                _prepareContentContext(
                    context: ApplicationRenderContext,
                    options: ApplicationRenderOptions,
                ): Promise<void>;
            }

            /** `client/applications/sheets/journal/journal-entry-sheet.mjs`. */
            class JournalEntrySheet extends api.DocumentSheetV2 {
                readonly document: foundry.documents.JournalEntry;
            }
        }

        namespace apps {
            /** `client/applications/apps/document-sheet-config.mjs:410`. */
            class DocumentSheetConfig {
                static registerSheet(
                    documentClass: typeof foundry.documents.JournalEntryPage,
                    scope: string,
                    sheetClass: typeof foundry.applications.sheets.journal.JournalEntryPageHandlebarsSheet,
                    options: { types: string[]; makeDefault: boolean; label: string },
                ): void;
            }
        }

        namespace ux {
            /** `client/applications/ux/text-editor.mjs`; pf2e replaces the implementation with its own. */
            class TextEditor {
                static get implementation(): typeof TextEditor;
                static enrichHTML(
                    html: string,
                    options: { relativeTo?: foundry.documents.ClientDocument; secrets?: boolean },
                ): Promise<string>;
            }
        }
    }
}
