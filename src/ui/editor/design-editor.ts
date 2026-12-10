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
import { namedWarningMessages } from '../design-messages';
import { elementLabelsOf } from '../element-labels';
import { runsOf } from '../refresh';
import { type ControlEdit, shownValueOf } from './controls';
import { foundryWords } from './foundry-words';
import { type WarningLink, warnedIds, warningLinks } from './models/checker';
import { type FormContext, allViews, keyedTitle } from './models/form';
import { type ImpactModel, impactModel } from './models/impact';
import { type MainModel, mainModel } from './models/main';
import { errorMessage, errorsByField, withReasons, withoutTyping } from './models/messages';
import { type NavigationModel, OVERVIEW, namedOwners, navigationModel } from './models/navigation';
import { OwnEdits, differsOnlyIn, keepsPaths, seenToSend } from './models/own-edits';
import { type ControlState, carriedData, carryOver, mayRetry } from './models/redraw';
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
    | {
          state: 'ready';
          navigation: NavigationModel;
          main: MainModel;
          warnings: WarningLink[];
          /** The mark of the design this drawing shows, which its controls and buttons are checked against. */
          drawn: string;
      };

/** How a commit is made: from the navigation, whose subject the selection then follows, and what to show again. */
interface CommitOptions {
    follow?: boolean;
    /** The raw value the GM entered, shown again in the field if the edit is refused. */
    attempt?: unknown;
    /** The value the control was drawn with, which decides whether a stale edit may be made again. */
    shown?: string;
    /** The mark of the design the control or button was drawn from (`markOf`). */
    drawn?: string;
    /** The id of the button the edit was made with, to give the focus back to once the sheet is drawn again. */
    refocus?: string;
}

/** What the GM entered for an edit that was not made, to show again in its field. */
const attemptOf = (edit: Edit, attempt: unknown): Map<FieldPath, unknown> =>
    new Map(attempt === undefined ? [] : [[edit.path, attempt]]);

/** A mark of a whole design, which tells two designs apart: what a form would see of the design itself. */
const markOf = (design: Design): string => formAt(design, OVERVIEW)?.seen ?? '';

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
    /** The design the drawing under way shows, which becomes `#shown` once it is in the page. */
    #drawing: Design | undefined;

    /** The GM's own edits here, which tell what a drawing is behind by. */
    readonly #own = new OwnEdits();

    /** The commits under way, which a structural edit waits for. */
    readonly #inFlight = new Set<Promise<void>>();

    /** The selection the last drawing showed, and whether this drawing shows another one. */
    #drawnSelection: FieldPath | undefined;
    #selectionChanged = false;

    /** The main column is being drawn again: its old fields are being taken out of the page. */
    #replacing = false;

    get replacing(): boolean {
        return this.#replacing;
    }

    /**
     * The id of the button to give the focus back to once the sheet is drawn again: set only as an edit or a
     * selection is made, since an action that draws nothing (a cancelled dialog) must not leave it waiting.
     */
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
        const checked = checkDesign(design);
        const messages = namedWarningMessages(design, checked);
        const worded = checked.map(({ elementId }, index) => ({ elementId, message: messages[index] }));
        const warned = warnedIds(worded);
        const navigation = this.#navigation(outline, warned);
        const paths = this.selected === OVERVIEW ? navigation.overview : [this.selected];
        const nodes = paths.flatMap((path) => formAt(design, path) ?? []);
        const context = this.#formContext(design, warned, navigation.navigated);
        const main = mainModel({ selected: this.selected, nodes, navigation, context });
        await this.#enrich(main);
        this.#drawing = design;
        this.#selectionChanged = this.#drawnSelection !== undefined && this.#drawnSelection !== this.selected;
        this.#drawnSelection = this.selected;
        const warnings = warningLinks(worded, navigation, this.#warningId);
        return { state: 'ready', navigation, main, warnings, drawn: markOf(design) };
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

    /** What the keyed item at a path is called in the design as it is stored now. */
    titleAt(path: FieldPath): string | undefined {
        const design = this.design;
        const node = design && formAt(design, path);
        return node ? keyedTitle(node, elementLabelsOf(design), foundryWords) : undefined;
    }

    /** What the last drawing showed at a path, for a button that the outline drew without a form. */
    seenOf(path: FieldPath): string | undefined {
        return this.#shown && formAt(this.#shown, path)?.seen;
    }

    /** Shows a part or an element in the main column, and gives the focus back to the button that asked. */
    async select(path: FieldPath, refocus?: string): Promise<void> {
        this.selected = path;
        if (refocus !== undefined) this.#refocus = refocus;
        this.#forget();
        await this.sheet.render({ parts: ['navigation', 'main'] });
    }

    #forget(): void {
        this.#errors = new Map();
        this.#attempts = new Map();
    }

    /**
     * Commits what a changed control asks for, or shows at the field why it cannot. `drawn` is the mark of the
     * design the control was drawn from.
     */
    async commitControl(asked: ControlEdit, drawn: string | undefined): Promise<void> {
        if ('unreadable' in asked) {
            this.#errors = new Map([[asked.path, [errorMessage({ code: asked.unreadable, data: {} }, foundryWords)]]]);
            this.#attempts = new Map();
            await this.sheet.render();
            return;
        }
        const { edit, attempt, shown } = asked;
        await this.commit(edit, {
            ...(attempt !== undefined && { attempt }),
            shown,
            ...(drawn !== undefined && { drawn }),
        });
    }

    /**
     * An open rich text editor saves itself when a structural edit redraws it away, and its save would then name a
     * place the edit may have moved. So it is saved first, and its commit is queued before the structural one.
     */
    #settleOpenEditors(): void {
        for (const editor of this.sheet.element.querySelectorAll<HTMLElement & { save(): void }>(
            'prose-mirror[open]',
        )) {
            editor.save();
        }
    }

    /**
     * Waits until every edit the GM has made so far is written: an open rich text editor is saved first, and so
     * committed. A structural edit waits for this, since what it hands back as seen must be read from the design
     * those edits made, and it must not be written before them.
     */
    async settled(): Promise<void> {
        this.#settleOpenEditors();
        await Promise.allSettled([...this.#inFlight]);
    }

    /**
     * What a structural button hands back as what the form saw, once `settled`: what its drawing showed
     * (`pressed`), or what is now at `seenAt` when only the GM's own edits in place came since that drawing.
     */
    seenToAct({ pressed, seenAt, drawn }: { pressed?: string; seenAt: FieldPath; drawn?: string }): string | undefined {
        const design = this.design;
        if (!design) return undefined;
        const fresh = formAt(design, seenAt)?.seen;
        return seenToSend({ pressed, fresh, inPlace: this.#inPlaceSince(drawn, design) });
    }

    #inPlaceSince(drawn: string | undefined, design: Design): boolean {
        return drawn !== undefined && this.#own.onlyInPlaceSince(drawn, markOf(design));
    }

    /**
     * Makes one edit and writes it. A refused edit writes nothing, and its reasons are shown at the fields they are
     * about, with what the GM entered still in the field. For a successful one the selection is settled before the
     * update is sent, since the update draws the sheet again from the stored design.
     */
    commit(edit: Edit, options: CommitOptions = {}): Promise<void> {
        if (options.refocus !== undefined) this.#refocus = options.refocus;
        const done = this.#commit(edit, options, false);
        this.#inFlight.add(done);
        void done.finally(() => this.#inFlight.delete(done));
        return done;
    }

    async #commit(edit: Edit, options: CommitOptions, retried: boolean): Promise<void> {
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
            // What the GM entered stays in the field, to try again, rather than the value the write did not replace.
            this.#errors = new Map();
            this.#attempts = attemptOf(edit, attempt);
            await this.sheet.render();
            return;
        }
        if (!result.ok) {
            const stale = result.errors.some(({ code }) => code === 'stale');
            const fresh = stale && !retried ? this.#retryable(edit, options) : undefined;
            if (fresh) return this.#commit({ ...edit, seen: fresh.seen }, options, true);
            const design = this.design;
            const shown = (field: FieldPath) => design !== undefined && formAt(design, field) !== undefined;
            if (attempt === undefined) {
                // Nothing typed to keep: what an earlier refused commit left in its field stays, with its reason.
                const reasons = errorsByField(withoutTyping(result.errors), edit.path, shown, foundryWords);
                this.#errors = withReasons(this.#errors, reasons);
            } else {
                this.#errors = errorsByField(result.errors, edit.path, shown, foundryWords);
                this.#attempts = attemptOf(edit, attempt);
            }
            await this.sheet.render();
            return;
        }
        const { written } = result;
        if (written) {
            const inPlace =
                keepsPaths(edit, result.path, written.before) &&
                differsOnlyIn(written.before, written.after, result.changed);
            this.#own.record({ from: markOf(written.before), to: markOf(written.after), inPlace });
        }
        // Nothing was written, so no update draws the sheet again.
        if (result.changed.length === 0) await this.sheet.render();
    }

    /**
     * The field a stale `set` was for, as it is stored now, when the edit may be made again (`mayRetry`). A stale
     * edit is common when the GM commits two fields of one item in quick succession, since what the form saw of an
     * item that a path reaches by position covers the whole item.
     */
    #retryable(edit: Edit, { shown, drawn }: CommitOptions): FormNode | undefined {
        const design = this.design;
        if (edit.kind !== 'set' || shown === undefined || !design) return undefined;
        const node = formAt(design, edit.path);
        const inPlace = this.#inPlaceSince(drawn, design);
        return node && 'value' in node && mayRetry({ stored: node.value, shown, inPlace }) ? node : undefined;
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
            const { seen, drawn = prior.dataset.drawn } = control.dataset;
            controls.push({
                path: keyOf(control),
                value: control.value,
                dirty: control.dataset.dirty === 'true',
                focused: control === focused,
                ...(selection && { selection }),
                shown: shownValueOf(control),
                ...(control instanceof HTMLInputElement && control.validity.badInput && { unreadable: true }),
                ...(seen !== undefined && { seen }),
                ...(drawn !== undefined && { drawn }),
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
        for (const state of carryOver(prior, new Set(present.keys()))) {
            const { path: key, value, dirty, focused, selection } = state;
            const control = present.get(key);
            if (!control || !isTextControl(control)) continue;
            if (dirty) {
                control.value = value;
                Object.assign(control.dataset, carriedData(state));
            }
            if (state.unreadable) this.#showUnreadable(control);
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

    /** Says at a number field that what the GM typed there could not be kept, since it was not a number. */
    #showUnreadable(control: HTMLElement): void {
        const field = control.closest('.editor-field');
        if (!field) return;
        const error = document.createElement('p');
        error.className = 'editor-error';
        error.innerHTML = '<i class="fa-solid fa-circle-exclamation" inert></i> ';
        error.append(errorMessage({ code: 'badNumber', data: {} }, foundryWords));
        field.classList.add('has-errors');
        field.append(error);
    }

    /**
     * After each drawing, once it is in the page: its design is the one the buttons were drawn from, and the focus
     * goes back to the control that asked for it, once.
     */
    afterDraw(): void {
        this.#shown = this.#drawing;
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
