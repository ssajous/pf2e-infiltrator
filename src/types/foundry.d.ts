// Hand-written declarations for the parts of Foundry VTT 14 (build 371) this module uses, and nothing more. There is
// no maintained type package for v14. Each declaration follows the source file named beside it, relative to the
// Foundry app root. Add to these only what module code calls.

/** Plain JSON-like data, such as a document's source. */
type FoundryData = Record<string, unknown>;

/** `common/constants.mjs`, DOCUMENT_OWNERSHIP_LEVELS. */
type OwnershipLevel = -1 | 0 | 1 | 2 | 3;

/**
 * `client/applications/_types.mjs`, ApplicationClickAction. `this` is the application, so a class types its actions
 * with itself and a handler written for another class does not compile.
 */
type ApplicationClickAction<App> = (this: App, event: PointerEvent, target: HTMLElement) => unknown;

/** `client/applications/_types.mjs`, ApplicationConfiguration, every field optional as subclasses give it. */
interface ApplicationOptions<App = never> {
    id?: string;
    classes?: string[];
    window?: {
        /** `client/applications/api/application.mjs`: localized when the window renders. */
        title?: string;
        icon?: string | false;
        resizable?: boolean;
    };
    actions?: Record<string, ApplicationClickAction<App>>;
    position?: { width?: number | 'auto'; height?: number | 'auto'; top?: number; left?: number };
    /** Page sheets only: classes added to the page's element inside the journal (`journal-entry-page-sheet.mjs`). */
    viewClasses?: string[];
    /** Document sheets only: the level a user needs to see it (`client/applications/api/document-sheet.mjs`). */
    viewPermission?: OwnershipLevel;
}

/** `client/applications/_types.mjs`, ApplicationRenderOptions. */
interface ApplicationRenderOptions {
    force?: boolean;
    parts?: string[];
    /** The tab to show, for an application with one tab group. */
    tab?: string;
}

/** `client/applications/_types.mjs`, ApplicationTab: one tab as `_prepareTabs` gives it to the template. */
interface ApplicationTab {
    id: string;
    group: string;
    active: boolean;
    cssClass?: string;
}

/** `client/applications/_types.mjs`, ApplicationTabsConfiguration. */
interface ApplicationTabsConfiguration {
    tabs: { id: string; icon?: string; label?: string }[];
    initial?: string;
}

/** The context a template renders with. */
type ApplicationRenderContext = Record<string, unknown>;

/** `client/applications/api/handlebars-application.mjs`, HandlebarsTemplatePart. */
interface HandlebarsTemplatePart {
    template: string;
    /** Partials the part uses, loaded with it. */
    templates?: string[];
    root?: boolean;
    scrollable?: string[];
}

/** An application built with `HandlebarsApplicationMixin(ApplicationV2)`. */
interface HandlebarsApplication extends foundry.applications.api.ApplicationV2 {
    _preparePartContext(
        partId: string,
        context: ApplicationRenderContext,
        options: ApplicationRenderOptions,
    ): Promise<ApplicationRenderContext>;
    /**
     * `client/applications/api/handlebars-application.mjs:88`: the parts this render may draw, from a copy of `PARTS`.
     * Called before `options.parts` is defaulted to every part returned, so clearing it there draws them all.
     */
    _configureRenderParts(options: ApplicationRenderOptions): Record<string, HandlebarsTemplatePart>;
    /**
     * `client/applications/api/handlebars-application.mjs:191`: puts the rendered parts into the window's content,
     * replacing each part's old element or appending a new one. Parts not rendered are left in place.
     */
    _replaceHTML(result: Record<string, HTMLElement>, content: HTMLElement, options: ApplicationRenderOptions): void;
    /**
     * `client/applications/api/handlebars-application.mjs:236`: reads a part's state (its focused control, by id or
     * name) before the new part replaces it.
     */
    _preSyncPartState(
        partId: string,
        newElement: HTMLElement,
        priorElement: HTMLElement,
        state: Record<string, unknown>,
    ): void;
}

interface HandlebarsApplicationClass {
    new (options?: ApplicationOptions): HandlebarsApplication;
    DEFAULT_OPTIONS: ApplicationOptions;
    PARTS: Record<string, HandlebarsTemplatePart>;
    TABS: Record<string, ApplicationTabsConfiguration>;
}

/** `client/applications/_types.mjs`, ApplicationHeaderControlsEntry. */
interface ApplicationHeaderControl {
    action: string;
    icon: string;
    label: string;
    onClick?: (event: PointerEvent) => unknown;
}

/** `client/applications/api/dialog.mjs`, DialogV2Button. */
interface DialogButton {
    action: string;
    label: string;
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
}

/** `client/_types.mjs`, KeybindingActionConfig, as far as this module sets it. */
interface KeybindingConfig {
    name: string;
    hint?: string;
    editable: { key: string; modifiers?: string[] }[];
    /** GM only. */
    restricted: boolean;
    onDown: () => boolean | void;
}

/** What `Hooks` passes to the handlers this module registers, by hook name. */
interface HookEvents {
    init: () => void;
    /** `client/data/client-backend.mjs`, #handleUpdateDocuments. */
    updateJournalEntry: (entry: foundry.documents.JournalEntry, changed: FoundryData) => void;
    updateJournalEntryPage: (page: foundry.documents.JournalEntryPage, changed: FoundryData) => void;
    createJournalEntryPage: (page: foundry.documents.JournalEntryPage) => void;
    deleteJournalEntryPage: (page: foundry.documents.JournalEntryPage) => void;
    updateActor: (actor: foundry.documents.Actor, changed: FoundryData) => void;
    deleteActor: (actor: foundry.documents.Actor) => void;
    deleteJournalEntry: (entry: foundry.documents.JournalEntry) => void;
    createSetting: (setting: foundry.documents.Setting) => void;
    updateSetting: (setting: foundry.documents.Setting) => void;
    /**
     * `client/documents/chat-message.mjs:407` and `:449`: on every client, for every render of a message. pf2e's own
     * `renderHTML` calls it too (`src/module/chat-message/document.ts` in pf2e 8.7.0).
     */
    renderChatMessageHTML: (message: foundry.documents.ChatMessage, html: HTMLElement) => void;
    /** `client/applications/api/application.mjs:590`: after every render, once per class in the chain: the Journal sidebar. */
    renderJournalDirectory: (app: foundry.applications.api.ApplicationV2, element: HTMLElement) => void;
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
    /** `client/applications/sidebar/tabs/chat.mjs:1180`: re-renders one message in the log (and its popout). */
};

declare const game: {
    user: foundry.documents.User;
    i18n: {
        localize(key: string): string;
        format(key: string, data: Record<string, string | number>): string;
        /** `client/helpers/localization.mjs:390`: whether the language file (or its fallback) has the key. */
        has(key: string): boolean;
    };
    settings: {
        register(namespace: string, key: string, config: SettingConfig): void;
        get(namespace: string, key: string): unknown;
        set(namespace: string, key: string, value: unknown): Promise<unknown>;
    };
    /**
     * `client/documents/abstract/directory-collection-mixin.mjs` (`get tree`, `#buildTree`): the sidebar's folder
     * tree of this collection's own folders, sorted as the sidebar shows them. The root node has no folder.
     */
    journal: foundry.utils.Collection<foundry.documents.JournalEntry> & { readonly tree: DirectoryTreeNode };
    /**
     * `client/documents/collections/users.mjs:70`: `activeGM` is the designated active GM, the one with the highest role
     * (a full GM before an assistant), ties going to the lowest id (`getDesignatedUser`); null when no GM is active.
     */
    users: foundry.utils.Collection<foundry.documents.User> & { readonly activeGM: foundry.documents.User | null };
    messages: foundry.utils.Collection<foundry.documents.ChatMessage>;
    /** `client/helpers/interaction/client-keybindings.mjs:155`. Register during `init` only. */
    keybindings: {
        register(namespace: string, action: string, config: KeybindingConfig): void;
    };
    actors: foundry.utils.Collection<foundry.documents.Actor> & {
        /** pf2e 8.7.0, `src/module/collection/actors.ts`: the active party, else the first party, else null. */
        party: Pf2ePartyActor | null;
    };
    /** The pf2e system's API (`src/scripts/set-game-pf2e.ts` in pf2e 8.7.0). */
    pf2e: Pf2eGame;
    /** `client/packages/module.mjs`: a module may set its own `api` for macros. */
    modules: { get(id: string): { api?: unknown } | undefined };
};

declare namespace foundry {
    namespace utils {
        /** `common/utils/collection.mjs`. */
        class Collection<Value> extends Map<string, Value> {
            find(predicate: (value: Value) => boolean): Value | undefined;
            filter(predicate: (value: Value) => boolean): Value[];
            /** `common/utils/collection.mjs:152`. */
            map<Mapped>(transformer: (value: Value) => Mapped): Mapped[];
        }
        /** `common/utils/helpers.mjs`: a random 16-character alphanumeric id. */
        function randomID(length?: number): string;
        /** `common/utils/helpers.mjs:1620`: `&`, `<`, `>`, `"` and `'` escaped for HTML text and quoted attributes. */
        function escapeHTML(value: unknown): string;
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
            ownership: Record<string, OwnershipLevel>;
            update(data: FoundryData): Promise<this | undefined>;
            delete(): Promise<this | undefined>;
            /** `client/documents/abstract/client-document.mjs:1117`: replaces this document with an exported one. */
            importFromJSON(json: string): Promise<this>;
        }

        class JournalEntry extends ClientDocument {
            static get implementation(): typeof JournalEntry;
            static create(data: FoundryData): Promise<JournalEntry | undefined>;
            readonly folder: { id: string } | null;
            readonly pages: foundry.utils.Collection<JournalEntryPage>;
            readonly sheet: foundry.applications.api.ApplicationV2;
            createEmbeddedDocuments(embeddedName: 'JournalEntryPage', data: FoundryData[]): Promise<JournalEntryPage[]>;
            /** Each update names the page by `_id`. */
            updateEmbeddedDocuments(
                embeddedName: 'JournalEntryPage',
                updates: FoundryData[],
            ): Promise<JournalEntryPage[]>;
        }

        class JournalEntryPage extends ClientDocument {
            readonly type: string;
            /** The page's own sheet, in edit mode (`client/documents/abstract/client-document.mjs:213`). */
            readonly sheet: foundry.applications.api.ApplicationV2;
            /** A data model instance for module sub-types. Narrow with `instanceof`. */
            readonly system: unknown;
            readonly parent: JournalEntry | null;
        }

        class User extends ClientDocument {
            readonly isGM: boolean;
            /** This client's own user. */
            readonly isSelf: boolean;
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

        /** `client/documents/chat-message.mjs`. */
        class ChatMessage extends ClientDocument {
            static get implementation(): typeof ChatMessage;
            /** `messageMode` is a key of `CONFIG.ChatMessage.modes` (`client/config.mjs:244`). */
            static create(
                data: FoundryData,
                options?: { messageMode?: 'public' | 'gm' },
            ): Promise<ChatMessage | undefined>;
            readonly speaker: { actor?: string | null; alias?: string };
            /** pf2e keeps a check's context under `flags.pf2e.context`. */
            readonly flags: Record<string, unknown>;
        }

        class Setting extends ClientDocument {
            readonly key: string;
        }

        namespace collections {
            /** `client/documents/collections/journal.mjs`. */
            class Journal {
                /**
                 * Shows the entry or page to the players who can observe it, and opens it on the caller's client.
                 * `users` empty shows it to every connected player who may observe it.
                 */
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
                get title(): string;
                render(options?: ApplicationRenderOptions): Promise<this>;
                /** `application.mjs:1613`. */
                changeTab(tab: string, group: string): void;
                close(): Promise<this>;
                _prepareContext(options: ApplicationRenderOptions): Promise<ApplicationRenderContext>;
                _onClose(options: object): void;
                /** `application.mjs:2188`: a change event inside the application's form. */
                _onChangeForm(formConfig: object, event: Event): void;
                /** After each render; the element is in place. */
                _onRender(context: ApplicationRenderContext, options: ApplicationRenderOptions): Promise<void>;
                /** `application.mjs:1778`: once, after the window element exists. */
                _onFirstRender(context: ApplicationRenderContext, options: ApplicationRenderOptions): Promise<void>;
            }

            /** `client/applications/api/handlebars-application.mjs`. */
            function HandlebarsApplicationMixin(base: typeof ApplicationV2): HandlebarsApplicationClass;

            /** `client/applications/api/document-sheet.mjs`. */
            class DocumentSheetV2 extends ApplicationV2 {
                /** `document-sheet.mjs:105`: whether the user may edit the document here. */
                get isEditable(): boolean;
                /** `document-sheet.mjs:234` (and `application.mjs:1756`): throws to refuse to draw. */
                _canRender(options: ApplicationRenderOptions): void;
            }

            /** `client/applications/api/dialog.mjs`. */
            class DialogV2 {
                /** Resolves to the action of the button pressed, or null if the dialog was closed. */
                static wait(config: {
                    window: { title: string };
                    content?: string;
                    buttons: DialogButton[];
                }): Promise<string | null>;
                /**
                 * Resolves to the form's data (`FormDataExtended#object`) when the OK button or Enter submits it, or
                 * null if the dialog was closed (`dialog.mjs:390`).
                 */
                static input(config: {
                    window: { title: string };
                    content: string;
                    ok: { label: string };
                    /** Called on every render (`dialog.mjs:420`). */
                    render?: (event: Event, dialog: ApplicationV2) => void;
                }): Promise<Record<string, unknown> | null>;
                /** Resolves to true for Yes, false for No, or null if the dialog was closed. */
                static confirm(config: { window: { title: string }; content: string }): Promise<boolean | null>;
            }
        }

        namespace sheets.journal {
            /** `client/applications/sheets/journal/journal-entry-page-hbs-sheet.mjs`. */
            class JournalEntryPageHandlebarsSheet extends api.DocumentSheetV2 {
                static EDIT_PARTS: Record<string, HandlebarsTemplatePart>;
                static VIEW_PARTS: Record<string, HandlebarsTemplatePart>;
                readonly page: foundry.documents.JournalEntryPage;
                /** `journal-entry-page-sheet.mjs:72`: shown inside its journal, not as its own edit window. */
                readonly isView: boolean;
                /**
                 * `client/applications/api/handlebars-application.mjs:236`: reads a part's state before it is
                 * replaced; `state` is handed on to `_syncPartState`.
                 */
                _preSyncPartState(
                    partId: string,
                    newElement: HTMLElement,
                    priorElement: HTMLElement,
                    state: Record<string, unknown>,
                ): void;
                /** `handlebars-application.mjs:280`: puts a part's state back once it is replaced. */
                _syncPartState(
                    partId: string,
                    newElement: HTMLElement,
                    priorElement: HTMLElement,
                    state: Record<string, unknown>,
                ): void;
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

        namespace handlebars {
            /** `client/applications/handlebars.mjs:102`. */
            function renderTemplate(path: string, data: object): Promise<string>;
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

interface DirectoryTreeNode {
    folder: { id: string; name: string } | null;
    children: DirectoryTreeNode[];
}
