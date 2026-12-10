import { RunPageModel } from '../../foundry/data-models';
import { readDesignPage } from '../../foundry/design';
import { commitDesignEdit } from '../../foundry/design-edits';
import { localize } from '../../foundry/i18n';
import { readParty } from '../../foundry/party';
import { runPageOf } from '../../foundry/run-store';
import { schemaErrorMessage } from '../../foundry/schema-messages';
import { checkDesign } from '../../rules/checker';
import {
    type Edit,
    type FieldPath,
    type FormNode,
    type OutlineNode,
    describeDesignFields,
    formAt,
    impactOfEdit,
    outlineOf,
} from '../../rules/editing';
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
import { errorMessage, errorsByField } from './models/messages';
import { elementLabels } from './models/names';
import { type NavigationModel, OVERVIEW, namedOwners, navigationModel } from './models/navigation';
import { type ControlState, carryOver, mayRetry } from './models/redraw';
import { selectionAfter, shownSelection } from './models/selection';
import { UI } from './models/words';

type JournalEntryPage = foundry.documents.JournalEntryPage;

/** The sheet the editor draws in: its page, its element, its element ids, and how to draw it again. */
interface EditorSheet {
    readonly page: JournalEntryPage;
    readonly id: string;
    readonly element: HTMLElement;
    render(options?: ApplicationRenderOptions): Promise<unknown>;
}

/** What edit mode draws: the design's form, or why there is none. */
type EditorModel =
    | { state: 'invalid'; errors: string[] }
    | { state: 'ready'; navigation: NavigationModel; main: MainModel; warnings: WarningLink[] };

/** How a commit is made: from the navigation, whose subject the selection then follows, and what to show again. */
interface CommitOptions {
    follow?: boolean;
    /** The raw value the GM entered, shown again in the field if the edit is refused. */
    attempt?: unknown;
    /** The value the control was drawn with, which decides whether a stale edit may be made again. */
    shown?: string;
}

/** The controls the editor commits from, whose typing a redraw must not lose. */
const COMMITTING = '[data-commit][data-path]';

/** A control's key in the form: its path, and whether it sets a value or switches a kind, which can share a path. */
const keyOf = (control: HTMLElement): string => `${control.dataset.commit}:${control.dataset.path}`;

type TextControl = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
const isTextControl = (element: Element): element is TextControl =>
    element instanceof HTMLInputElement ||
    element instanceof HTMLTextAreaElement ||
    element instanceof HTMLSelectElement;

function selectionOf(control: TextControl): [number, number] | undefined {
    if (control instanceof HTMLSelectElement) return undefined;
    try {
        const { selectionStart, selectionEnd } = control;
        return selectionStart === null || selectionEnd === null ? undefined : [selectionStart, selectionEnd];
    } catch {
        // A number input has no caret to read (`HTMLInputElement#selectionStart` throws for it).
        return undefined;
    }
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

    /** The design as the last drawing showed it, which the navigation's buttons hand back what they saw from. */
    #shown: Design | undefined;

    /** The selection the last drawing showed, and whether this drawing shows another one. */
    #drawnSelection: FieldPath | undefined;
    #selectionChanged = false;

    /** The main column is being drawn again: its old fields are being taken out of the page. */
    #replacing = false;

    get replacing(): boolean {
        return this.#replacing;
    }

    /** The id of the control to give the focus back to once the sheet is drawn again. */
    #refocus: string | undefined;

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
    #warningId = (index: number): string => `${this.sheet.id}-warning-${index}`;

    async model(): Promise<EditorModel> {
        // A drawing that failed half way left no field being replaced.
        this.#replacing = false;
        const reading = readDesignPage(this.page);
        if (!reading.ok) return { state: 'invalid', errors: (reading.errors ?? []).map(schemaErrorMessage) };
        const { design } = reading;
        const outline = outlineOf(design);
        const labels = elementLabels(outline, foundryWords);
        const called = (value: unknown) => (typeof value === 'string' ? (labels.get(value) ?? value) : value);
        // The design check names elements by id; here each is called as the navigation calls it.
        const worded = checkDesign(design).map((warning) => ({
            elementId: warning.elementId,
            message: warningMessage({
                ...warning,
                elementId: String(called(warning.elementId)),
                data: Object.fromEntries(Object.entries(warning.data).map(([key, value]) => [key, called(value)])),
            } as typeof warning),
        }));
        const warned = warnedIds(worded);
        const navigation = this.#navigation(outline, warned);
        const paths = this.selected === OVERVIEW ? navigation.overview : [this.selected];
        const nodes = paths.flatMap((path) => formAt(design, path) ?? []);
        const context = this.#formContext(design, warned, navigation.navigated);
        const main = mainModel({ selected: this.selected, nodes, navigation, context });
        await this.#enrich(main);
        this.#shown = design;
        this.#selectionChanged = this.#drawnSelection !== undefined && this.#drawnSelection !== this.selected;
        this.#drawnSelection = this.selected;
        return { state: 'ready', navigation, main, warnings: warningLinks(worded, navigation, this.#warningId) };
    }

    /** The navigation, with the selection moved back to its part when what it named is gone. */
    #navigation(outline: OutlineNode[], warned: Set<string>): NavigationModel {
        const build = (selected: FieldPath) =>
            navigationModel({
                outline,
                selected,
                words: foundryWords,
                warned,
                named: namedElements(),
                domId: this.#domId,
            });
        let navigation = build(this.selected);
        const shown = shownSelection(this.selected, this.#lastPart, navigation.shown);
        if (shown !== this.selected) {
            this.selected = shown;
            navigation = build(shown);
        }
        this.#lastPart = navigation.selectedPart ?? OVERVIEW;
        return navigation;
    }

    #formContext(design: Design, warned: Set<string>, navigated: Set<FieldPath>): FormContext {
        const party = readParty(game.actors.party);
        return {
            design,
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
        for (const view of main.fields.flatMap(allViews)) {
            if (view.partial !== 'text' || view.form !== 'rich') continue;
            view.enriched = await foundry.applications.ux.TextEditor.implementation.enrichHTML(view.value, {
                relativeTo: this.page,
                secrets: true,
            });
        }
    }

    /** What the last drawing showed at a path, for a button that the outline drew without a form. */
    seenOf(path: FieldPath): string | undefined {
        return this.#shown && formAt(this.#shown, path)?.seen;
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

    /** Commits what a changed control asks for, or shows at the field why it cannot. */
    async commitControl(asked: ControlEdit): Promise<void> {
        if ('unreadable' in asked) {
            this.#errors = new Map([[asked.path, [errorMessage({ code: asked.unreadable, data: {} }, foundryWords)]]]);
            this.#attempts = new Map();
            await this.sheet.render();
            return;
        }
        const { edit, attempt, shown } = asked;
        await this.commit(edit, { ...(attempt !== undefined && { attempt }), shown });
    }

    /**
     * An open rich text editor saves itself when a structural edit redraws it away, and its save would then name a
     * place the edit may have moved. So it is saved first, and its commit is queued before the structural one.
     */
    settleOpenEditors(): void {
        for (const editor of this.sheet.element.querySelectorAll<HTMLElement & { save(): void }>(
            'prose-mirror[open]',
        )) {
            editor.save();
        }
    }

    /**
     * Makes one edit and writes it. A refused edit writes nothing, and its reasons are shown at the fields they are
     * about, with what the GM entered still in the field. For a successful one the selection is settled before the
     * update is sent, since the update draws the sheet again from the stored design.
     */
    async commit(edit: Edit, options: CommitOptions = {}, retried = false): Promise<void> {
        const { follow = false, attempt } = options;
        const before = this.selected;
        const result = await commitDesignEdit(this.page, edit, ({ design, path }) => {
            this.#forget();
            const resolves = (at: FieldPath) => formAt(design, at) !== undefined;
            this.selected = selectionAfter({ selected: this.selected, edit, subject: path, follow, resolves });
        });
        if (!result) {
            this.selected = before;
            ui.notifications.error(localize(`${UI}.NotSaved`));
            await this.sheet.render();
            return;
        }
        if (!result.ok) {
            const stale = result.errors.some(({ code }) => code === 'stale');
            const fresh = stale && !retried ? this.#retryable(edit, options.shown) : undefined;
            if (fresh) return this.commit({ ...edit, seen: fresh.seen }, options, true);
            const design = this.design;
            const shown = (field: FieldPath) => design !== undefined && formAt(design, field) !== undefined;
            this.#errors = errorsByField(result.errors, edit.path, shown, foundryWords);
            this.#attempts = new Map(attempt === undefined ? [] : [[edit.path, attempt]]);
            await this.sheet.render();
            return;
        }
        // Nothing was written, so no update draws the sheet again.
        if (result.changed.length === 0) await this.sheet.render();
    }

    /**
     * The field a stale `set` was for, as it is stored now, when the edit may be made again: the field is still there
     * and still holds what the GM saw. A stale edit is common when something beside the field changed, since what
     * the form saw of an item in a list covers the whole item.
     */
    #retryable(edit: Edit, shown: string | undefined): FormNode | undefined {
        const design = this.design;
        if (edit.kind !== 'set' || shown === undefined || !design) return undefined;
        const node = formAt(design, edit.path);
        return node && 'value' in node && mayRetry(node.value, shown) ? node : undefined;
    }

    /** Reads, before a redraw of the main column, what the GM has typed and where the focus is. */
    captureControls(partId: string, prior: HTMLElement, state: Record<string, unknown>): void {
        if (partId !== 'main') return;
        this.#replacing = true;
        const focused = prior.querySelector(':focus')?.closest(COMMITTING);
        const controls: ControlState[] = [];
        for (const control of prior.querySelectorAll<HTMLElement>(COMMITTING)) {
            if (!isTextControl(control)) continue;
            const selection = control === focused ? selectionOf(control) : undefined;
            controls.push({
                path: keyOf(control),
                value: control.value,
                dirty: control.dataset.dirty === 'true',
                focused: control === focused,
                ...(selection && { selection }),
            });
        }
        state.editorControls = controls;
    }

    /** Puts back, after a redraw of the main column, what the GM had typed and where the focus was. */
    restoreControls(partId: string, next: HTMLElement, state: Record<string, unknown>): void {
        if (partId !== 'main') return;
        this.#replacing = false;
        if (this.#selectionChanged) next.scrollTop = 0;
        const present = new Map<string, HTMLElement>();
        for (const control of next.querySelectorAll<HTMLElement>(COMMITTING)) present.set(keyOf(control), control);
        const prior = (state.editorControls ?? []) as ControlState[];
        for (const { path: key, value, dirty, focused, selection } of carryOver(prior, new Set(present.keys()))) {
            const control = present.get(key);
            if (!control || !isTextControl(control)) continue;
            if (dirty) {
                control.value = value;
                control.dataset.dirty = 'true';
            }
            if (!focused) continue;
            control.focus();
            if (selection && !(control instanceof HTMLSelectElement)) {
                try {
                    control.setSelectionRange(...selection);
                } catch {
                    // A number input takes no caret.
                }
            }
        }
    }

    /** Gives the focus back to a control after the next drawing, when that drawing still has it. */
    refocusAfterDraw(id: string): void {
        this.#refocus = id;
    }

    /** After each drawing: the focus goes back to the control that asked for it, once. */
    restoreFocus(): void {
        const id = this.#refocus;
        this.#refocus = undefined;
        if (id === undefined) return;
        this.sheet.element.querySelector<HTMLElement>(`#${CSS.escape(id)}`)?.focus();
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
