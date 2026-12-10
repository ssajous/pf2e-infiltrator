import { RunPageModel } from '../../foundry/data-models';
import { readDesignPage } from '../../foundry/design';
import { commitDesignEdit } from '../../foundry/design-edits';
import { localize } from '../../foundry/i18n';
import { readParty } from '../../foundry/party';
import { runPageOf } from '../../foundry/run-store';
import { schemaErrorMessage } from '../../foundry/schema-messages';
import { checkDesign } from '../../rules/checker';
import { type Edit, type FieldPath, describeDesignFields, formAt, impactOfEdit } from '../../rules/editing';
import { NO_PARTY } from '../../rules/party';
import type { Design } from '../../rules/schema/design';
import type { IdOwner } from '../../rules/schema/field-meta';
import { warningMessage } from '../design-messages';
import { runsOf } from '../refresh';
import type { ControlEdit } from './controls';
import { foundryWords } from './foundry-words';
import { type WarningLink, warnedIds, warningLinks } from './models/checker';
import { type FormContext, allViews } from './models/form';
import { type ImpactModel, impactModel } from './models/impact';
import { type MainModel, mainModel } from './models/main';
import { errorsByField } from './models/messages';
import { type NavigationModel, OVERVIEW, namedOwners, navigationModel } from './models/navigation';
import { UI } from './models/words';

type JournalEntryPage = foundry.documents.JournalEntryPage;

/** The sheet the editor draws in: its page, its element ids, and how to draw it again. */
export interface EditorSheet {
    readonly page: JournalEntryPage;
    readonly id: string;
    render(options?: ApplicationRenderOptions): Promise<unknown>;
}

/** What edit mode draws: the design's form, or why there is none. */
export type EditorModel =
    | { state: 'gmOnly' }
    | { state: 'invalid'; errors: string[] }
    | { state: 'ready'; navigation: NavigationModel; main: MainModel; warnings: WarningLink[] };

/** How a commit moves the selection: to the subject of the edit, when the GM made it from the navigation. */
export interface CommitOptions {
    follow?: boolean;
    attempt?: unknown;
}

let named: Set<IdOwner> | undefined;
const namedElements = (): Set<IdOwner> => (named ??= namedOwners(describeDesignFields()));

/**
 * The editor in a design page's edit mode (spec section 19): what is selected, why the last edit was refused, and
 * the one way an edit is made. Every change is one rules edit and one update of the page; the page's own update
 * then draws the sheet again from the stored design.
 */
export class DesignEditor {
    /** The part or element the main column shows. */
    selected: FieldPath = OVERVIEW;

    /** The part the selection was last in, to fall back to when what was selected is gone. */
    #lastPart: FieldPath = OVERVIEW;

    #errors = new Map<FieldPath, string[]>();
    #attempts = new Map<FieldPath, unknown>();

    constructor(private readonly sheet: EditorSheet) {}

    get page(): JournalEntryPage {
        return this.sheet.page;
    }

    /** The design as it is stored, when it parses. */
    get design(): Design | undefined {
        const reading = readDesignPage(this.page);
        return reading.ok ? reading.design : undefined;
    }

    #domId = (path: FieldPath): string => `${this.sheet.id}-field-${path}`;

    async model(): Promise<EditorModel> {
        if (!game.user.isGM) return { state: 'gmOnly' };
        const reading = readDesignPage(this.page);
        if (!reading.ok) return { state: 'invalid', errors: (reading.errors ?? []).map(schemaErrorMessage) };
        const { design } = reading;
        const worded = checkDesign(design).map((warning) => ({
            elementId: warning.elementId,
            message: warningMessage(warning),
        }));
        const warned = warnedIds(worded);
        const navigation = this.#navigation(design, warned);
        const context = this.#formContext(warned, navigation.navigated);
        const node = this.selected === OVERVIEW ? undefined : formAt(design, this.selected);
        const main = mainModel({ selected: this.selected, node, navigation, context });
        await this.#enrich(main);
        return { state: 'ready', navigation, main, warnings: warningLinks(worded, navigation) };
    }

    /** The navigation, with the selection moved back to its part when what it named is gone. */
    #navigation(design: Design, warned: Set<string>): NavigationModel {
        const form = formAt(design, OVERVIEW);
        if (!form) throw new Error('a design always has a form');
        const build = () =>
            navigationModel({
                design: form,
                selected: this.selected,
                context: { words: foundryWords, warned },
                named: namedElements(),
            });
        let navigation = build();
        if (navigation.selectedPart === undefined) {
            this.selected = this.#lastPart;
            navigation = build();
        }
        this.#lastPart = navigation.selectedPart ?? OVERVIEW;
        return navigation;
    }

    #formContext(warned: Set<string>, navigated: Set<FieldPath>): FormContext {
        const party = readParty(game.actors.party);
        return {
            words: foundryWords,
            errors: this.#errors,
            attempts: this.#attempts,
            warned,
            navigated,
            named: namedElements(),
            party: party.found ? party.party : NO_PARTY,
            partyFound: party.found,
            domId: this.#domId,
        };
    }

    /** Rich text is shown as Foundry enriches it until the GM opens it to edit. */
    async #enrich(main: MainModel): Promise<void> {
        const rich = main.fields.flatMap(allViews).filter((view) => view.partial === 'text' && view.form === 'rich');
        for (const view of rich) {
            if (view.partial !== 'text') continue;
            view.enriched = await foundry.applications.ux.TextEditor.implementation.enrichHTML(view.value, {
                relativeTo: this.page,
                secrets: true,
            });
        }
    }

    /** Shows a part or an element in the main column. */
    async select(path: FieldPath): Promise<void> {
        this.selected = path;
        this.#forget();
        await this.sheet.render({ parts: ['navigation', 'main'] });
    }

    #forget(): void {
        this.#errors = new Map();
        this.#attempts = new Map();
    }

    /** Commits what a changed control asks for. */
    commitControl({ edit, attempt }: ControlEdit): Promise<void> {
        return this.commit(edit, attempt === undefined ? {} : { attempt });
    }

    /**
     * Makes one edit and writes it. A refused edit writes nothing, and its reasons are shown at the fields they are
     * about, with what the GM entered still in the field. A successful one leaves drawing to the page's update,
     * unless the selection moved or nothing needed writing.
     */
    async commit(edit: Edit, { follow = false, attempt }: CommitOptions = {}): Promise<void> {
        const result = await commitDesignEdit(this.page, edit);
        if (!result) {
            ui.notifications.error(localize('Errors.PickFailed'));
            return;
        }
        if (!result.ok) {
            const design = this.design;
            const shown = (field: FieldPath) => design !== undefined && formAt(design, field) !== undefined;
            this.#errors = errorsByField(result.errors, edit.path, shown, foundryWords);
            const stale = result.errors.some(({ code }) => code === 'stale');
            this.#attempts = new Map(attempt === undefined || stale ? [] : [[edit.path, attempt]]);
            await this.sheet.render();
            return;
        }
        const hadErrors = this.#errors.size > 0;
        this.#forget();
        const moved = this.#follow(result.design, edit, result.path, follow);
        if (moved || hadErrors || result.changed.length === 0) await this.sheet.render();
    }

    /**
     * Moves the selection after an edit: to its subject when asked, or to the renamed element when the selection was
     * what was renamed. Whether it was is told by the selection no longer being there.
     */
    #follow(design: Design, edit: Edit, subject: FieldPath, follow: boolean): boolean {
        const before = this.selected;
        if (follow) this.selected = subject;
        else if (edit.kind === 'rename' && before !== OVERVIEW && formAt(design, before) === undefined) {
            this.selected = subject;
        }
        return this.selected !== before;
    }

    /** What each run of this design would lose by an edit, or undefined when no run plays it. */
    impactOf(edit: Edit): ImpactModel | undefined {
        const entry = this.page.parent;
        const design = this.design;
        if (!entry || !design) return undefined;
        const losses = runsOf(entry).flatMap((run) => {
            const system = runPageOf(run)?.system;
            const parsed = system instanceof RunPageModel ? system.parsed : undefined;
            return parsed?.ok ? [{ name: run.name, impact: impactOfEdit(design, edit, parsed.run.log) }] : [];
        });
        return losses.length > 0 ? impactModel(losses, foundryWords) : undefined;
    }

    /** The words a new value starts with where it needs some and the GM was not asked. */
    static newText(): string {
        return localize(`${UI}.NewText`);
    }
}
