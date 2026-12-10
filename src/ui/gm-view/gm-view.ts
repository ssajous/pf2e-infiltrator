import { MODULE_ID } from '../../constants';
import { GM_VIEW_LAYOUTS, type GmViewLayout, gmViewLayout, setGmViewLayout } from '../../foundry/settings';
import { shownCards } from '../../foundry/cards';
import { readDesign } from '../../foundry/design';
import { format, localize } from '../../foundry/i18n';
import { foundParty, membersOfParty, partyActorFor, readParty } from '../../foundry/party';
import { type RunView, appendEvent, currentState, membersOf, runPageOf } from '../../foundry/run-store';
import type { PartyMember } from '../../rules/party';
import { RunPageModel } from '../../foundry/data-models';
import type { Design } from '../../rules/schema/design';
import type { EventStamp, LogEvent } from '../../rules/schema/events';
import type { Run } from '../../rules/schema/run';
import { templatePath } from '../templates';
import { GM_VIEW_ACTIONS } from './actions';
import type { PlayerUser } from './models/show';
import { setEdgePointHolder } from './actions/edge-points';
import { type FeasibilityInputs, runInputs } from '../../foundry/feasibility-inputs';
import { mountFeasibilityPanel } from '../feasibility/panel';
import { PART_PARTIALS } from './part-partials';
import { stampControlIds } from './control-ids';
import { gmViewSize, windowTitle } from './window-size';
import { type Picker, isPicker } from './pickers';
import type { GmViewInput } from './models/input';
import { type FocusKey, type FocusMemory, focusKeyText, moveFocus, settleFocus } from './models/focus';
import { PART_CONTEXTS, isPart } from './parts';
import type { GmViewPart } from './actions/data';
import { moveInList, setListTabStop } from './list-keys';

type JournalEntry = foundry.documents.JournalEntry;

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/** A part's template and the partials it uses. */
const part = (name: keyof typeof PART_PARTIALS): HandlebarsTemplatePart => ({
    template: templatePath(`gm-view/${name}.hbs`),
    templates: PART_PARTIALS[name].map((partial) => templatePath(`gm-view/${partial}.hbs`)),
    scrollable: [''],
});

/** The run tab's parts in each layout (focus mode spec section 5.1); the tabs and the layout toggle are in both. */
const LAYOUT_PARTS = {
    focus: ['command', 'list', 'focus'],
    full: ['strip', 'left', 'right'],
} as const satisfies Record<GmViewLayout, readonly (keyof typeof PART_PARTIALS)[]>;

const partsNotIn = (layout: GmViewLayout): string[] =>
    GM_VIEW_LAYOUTS.filter((other) => other !== layout).flatMap((other) => LAYOUT_PARTS[other]);

type TabId = 'run' | 'preparation' | 'estimate';

/** The tab each part is drawn in, when it is not the run tab. */
const TAB_OF_PART: Partial<Record<string, TabId>> = { preparation: 'preparation', estimate: 'estimate' };

/** The render context: what every part is drawn from, or why the run cannot be drawn, and the tabs. */
interface GmViewContext extends ApplicationRenderContext {
    input?: GmViewInput;
    problem?: string;
    tabs?: Record<TabId, ApplicationTab>;
    /** The feasibility panel's inputs as the run gives them, before the GM's own changes. */
    estimateDefaults?: FeasibilityInputs;
}

/**
 * The GM's window on one run (spec section 10), in one of two layouts the user picks: focus (command and party bars,
 * a list of everything, one focused item) or Full view (a top strip, and two columns that scroll on their own). Every
 * part is drawn from the run's replayed state, so the window only ever re-renders: the hooks in `refresh.ts` call
 * `render` whenever the run, its design or the party changes on this client.
 */
export class GmView extends HandlebarsApplicationMixin(ApplicationV2) {
    static override DEFAULT_OPTIONS: ApplicationOptions<GmView> = {
        classes: [MODULE_ID, 'gm-view'],
        window: { icon: 'fa-solid fa-user-secret', resizable: true },
        position: { width: 1200, height: 780 },
        actions: GM_VIEW_ACTIONS,
    };

    /**
     * Three tabs: the run, preparation, and the feasibility estimate. ApplicationV2 switches them
     * (`client/applications/api/application.mjs`).
     */
    static override TABS = {
        primary: {
            tabs: [
                { id: 'run', icon: 'fa-solid fa-person-running', label: 'PF2EInfiltrator.GmView.Tab.run' },
                { id: 'preparation', icon: 'fa-solid fa-list-check', label: 'PF2EInfiltrator.GmView.Tab.preparation' },
                { id: 'estimate', icon: 'fa-solid fa-calculator', label: 'PF2EInfiltrator.GmView.Tab.estimate' },
            ],
            initial: 'run',
        },
    };

    // The tab navigation is core's own template; the run tab is three parts in either layout (`LAYOUT_PARTS`), the
    // Preparation and Estimate tabs one each.
    static override PARTS = {
        tabs: { template: 'templates/generic/tab-navigation.hbs' },
        layout: part('layout'),
        strip: part('strip'),
        left: part('left'),
        right: part('right'),
        command: part('command'),
        list: part('list'),
        focus: part('focus'),
        preparation: part('preparation'),
        estimate: part('estimate'),
    };

    /** The run journal's id. Documents are looked up on every use, since a re-import replaces pages. */
    readonly runId: string;

    /** The PC the GM picked on an individual obstacle or an every-PC complication. It lives as long as the window. */
    readonly pickedPcs = new Map<string, string>();

    /** The option the GM named for the next result on an obstacle. A result uses it up. */
    readonly namedOptions = new Map<string, string>();

    /** The count of successes picked for each group-scored complication. */
    readonly groupSuccesses = new Map<string, number>();

    /** The complication picked to trigger by hand. */
    triggerChoice: string | undefined;

    /** The idle timer picked to start by hand. */
    timerChoice: string | undefined;

    /** The holder picked for the next grant from each library entry. */
    readonly libraryHolders = new Map<string, string>();

    /** Where each spent Edge Point's follow-up result goes, as `kind:id`. */
    readonly followUpTargets = new Map<string, string>();

    /** Spent Edge Points whose follow-up the GM has applied from this window. */
    readonly followedUp = new Set<string>();

    /** Whom each card is shown to next, by `subjectKey`: everyone or a user id. */
    readonly showTargets = new Map<string, string>();

    /** The item the focus pane shows. Kept by kind and id while the run changes (focus mode spec section 5.6). */
    focused: FocusKey | undefined;

    /** The list groups the GM collapsed or expanded, by group id. They last as long as the window. */
    readonly collapsedToggles = new Set<string>();

    /** A Needs you item the GM resolved from its own pane: once it stops waiting, focus moves on (`noteResolved`). */
    resolvedFromFocus: FocusKey | undefined;

    /** An item the GM removed from its own pane: once it is gone, focus goes back (`noteRemoved`). */
    removedFromFocus: FocusKey | undefined;

    /** The last item focused that did not wait, where focus goes back once nothing waits. */
    #beforeNeeds: FocusKey | undefined;

    /** The layout this window was last configured to draw; the user's setting before the first render. */
    #layout: GmViewLayout | undefined;

    constructor(runId: string) {
        // Sized to the browser window when it opens, so that a small screen is not cramped and a large one is used.
        const size = gmViewSize({ width: window.innerWidth, height: window.innerHeight });
        super({ id: `${MODULE_ID}-gm-view-${runId}`, position: size });
        this.runId = runId;
    }

    get runEntry(): JournalEntry | undefined {
        return game.journal.get(this.runId);
    }

    get runPage() {
        return this.runEntry && runPageOf(this.runEntry);
    }

    override get title(): string {
        return windowTitle(this.runEntry?.name ?? '', format('GmView.Title', { run: '' }));
    }

    /** The stored run, without replaying it. */
    get run(): Run | undefined {
        const system = this.runPage?.system;
        if (!(system instanceof RunPageModel)) return undefined;
        const parsed = system.parsed;
        return parsed.ok ? parsed.run : undefined;
    }

    /** The design journal the run plays. */
    get designEntry(): JournalEntry | undefined {
        const run = this.run;
        return run && game.journal.get(run.designId);
    }

    /** The run replayed now, or undefined when it cannot be read. */
    get reading(): RunView | undefined {
        const runPage = this.runPage;
        const reading = runPage && currentState(runPage);
        return reading?.ok ? reading.view : undefined;
    }

    /** The players who are not GMs, whom a card can be shown to. */
    get players(): PlayerUser[] {
        return game.users.filter((user) => !user.isGM).map(({ id, name }) => ({ id, name }));
    }

    /** The design the run plays, without replaying the run. */
    get design(): Design | undefined {
        const run = this.run;
        const reading = run && readDesign(run.designId);
        return reading?.ok ? reading.design : undefined;
    }

    /** The PCs, without replaying the run. */
    get members(): PartyMember[] {
        const run = this.run;
        return run ? membersOfParty(readParty(partyActorFor(run.partyId))) : [];
    }

    /** Appends an event to the run's log. `alongside` changes other stored fields in the same update. */
    async append(build: (stamp: EventStamp) => LogEvent, alongside: Partial<Pick<Run, 'hasActed'>> = {}) {
        const runPage = this.runPage;
        return runPage ? appendEvent(runPage, build, alongside) : undefined;
    }

    get layout(): GmViewLayout {
        return this.#layout ?? gmViewLayout();
    }

    /** The part that draws what Full view draws in a column: in the focus layout, the focus pane. */
    partShowing(part: GmViewPart): string {
        return this.layout === 'focus' && part !== 'preparation' ? 'focus' : part;
    }

    /** Saves the user's layout and draws the window in it. */
    async setLayout(layout: GmViewLayout): Promise<void> {
        await setGmViewLayout(layout);
        await this.render();
    }

    get #focusMemory(): FocusMemory {
        return {
            focused: this.focused,
            resolvedFromFocus: this.resolvedFromFocus,
            removedFromFocus: this.removedFromFocus,
            beforeNeeds: this.#beforeNeeds,
        };
    }

    #remember({ focused, resolvedFromFocus, removedFromFocus, beforeNeeds }: FocusMemory): void {
        this.focused = focused;
        this.resolvedFromFocus = resolvedFromFocus;
        this.removedFromFocus = removedFromFocus;
        this.#beforeNeeds = beforeNeeds;
    }

    /** Focuses an item the GM picked, and redraws only the list's marker and the pane. */
    async focusOn(key: FocusKey): Promise<void> {
        const reading = this.reading;
        this.#remember(reading ? moveFocus(this.#inputOf(reading), this.#focusMemory, key) : { focused: key });
        await this.render({ parts: ['list', 'focus'] });
    }

    #inputOf(view: RunView): GmViewInput {
        const { party } = view;
        return {
            design: view.design,
            state: view.state,
            members: membersOf(view),
            partyFound: party.found,
            shown: this.runEntry ? shownCards(this.runEntry) : [],
            players: this.players,
            showTargets: this.showTargets,
            pickedPcs: this.pickedPcs,
            namedOptions: this.namedOptions,
            hasActed: view.run.hasActed,
            groupSuccesses: this.groupSuccesses,
            triggerChoice: this.triggerChoice,
            timerChoice: this.timerChoice,
            libraryHolders: this.libraryHolders,
            followUpTargets: this.followUpTargets,
            followedUp: this.followedUp,
            layout: this.layout,
            focused: this.focused,
            collapsedToggles: this.collapsedToggles,
        };
    }

    override async _prepareContext(options: ApplicationRenderOptions): Promise<GmViewContext> {
        const context = await super._prepareContext(options);
        const runPage = this.runPage;
        const reading = runPage && currentState(runPage);
        if (!reading?.ok) return { ...context, problem: localize('GmView.WindowUnavailable') };
        const { view } = reading;
        if (this.layout === 'focus') this.#remember(settleFocus(this.#inputOf(view), this.#focusMemory));
        return {
            ...context,
            input: this.#inputOf(view),
            estimateDefaults: runInputs(foundParty(view.party), view.state),
        };
    }

    override async _preparePartContext(
        partId: string,
        context: GmViewContext,
        options: ApplicationRenderOptions,
    ): Promise<ApplicationRenderContext> {
        const partContext = await super._preparePartContext(partId, context, options);
        const tab = context.tabs?.[TAB_OF_PART[partId] ?? 'run'];
        // Without a run to draw, the strip shows why and the columns stay empty.
        if (!context.input || !isPart(partId)) return { ...partContext, tab, problem: context.problem };
        return { ...partContext, tab, ...(await PART_CONTEXTS[partId](context.input)) };
    }

    /**
     * Keeps the run tab's parts of the user's layout only. A window last drawn in the other layout (the user switched
     * it here or in another GM view) is drawn whole, so that a part render asked for in the old layout's terms does
     * not leave the window half in each (`client/applications/api/handlebars-application.mjs:88`).
     */
    override _configureRenderParts(options: ApplicationRenderOptions): Record<string, HandlebarsTemplatePart> {
        const parts = super._configureRenderParts(options);
        const layout = gmViewLayout();
        if (layout !== this.#layout) options.parts = undefined;
        this.#layout = layout;
        for (const other of partsNotIn(layout)) delete parts[other];
        return parts;
    }

    /**
     * After a switch of layout the other layout's parts are still in the window: Foundry replaces only the parts it
     * renders (`handlebars-application.mjs:191`). They go here, before the window is painted, and the root says which
     * layout it is in, for the stylesheet.
     */
    override _replaceHTML(
        result: Record<string, HTMLElement>,
        content: HTMLElement,
        options: ApplicationRenderOptions,
    ): void {
        super._replaceHTML(result, content, options);
        for (const other of partsNotIn(this.layout))
            content.querySelector(`:scope > [data-application-part="${other}"]`)?.remove();
        for (const layout of GM_VIEW_LAYOUTS)
            this.element.classList.toggle(`is-${layout}-layout`, layout === this.layout);
    }

    /**
     * The pickers keep their choice in the view, as the PC chips do, so that a re-render (any change to the run)
     * does not reset them before the GM presses the button next to them. One listener on the window, bound once,
     * serves every picker a render draws: a partial render that leaves a part alone adds nothing to it.
     */
    override async _onFirstRender(context: ApplicationRenderContext, options: ApplicationRenderOptions): Promise<void> {
        await super._onFirstRender(context, options);
        this.element.addEventListener('change', (event) => {
            const select = event.target;
            if (select instanceof HTMLSelectElement && select.dataset.choice) this.#choose(select);
        });
    }

    /** What each picker does with its value. A picker that writes reports a failure, as Apply does. */
    readonly #pickers: Record<Picker, (key: string, value: string) => void | Promise<unknown>> = {
        trigger: (_key, value) => {
            this.triggerChoice = value;
        },
        timer: (_key, value) => {
            this.timerChoice = value;
        },
        successes: (key, value) => {
            this.groupSuccesses.set(key, Number(value));
        },
        libraryHolder: (key, value) => {
            this.libraryHolders.set(key, value);
        },
        showTo: (key, value) => {
            this.showTargets.set(key, value);
        },
        // The Apply next to the picker sends what the model drew as picked, so the part is drawn again with the pick.
        followUp: (key, value) => {
            this.followUpTargets.set(key, value);
            return this.render({ parts: [this.partShowing('right')] });
        },
        holder: (key, value) => setEdgePointHolder(this, key, value),
    };

    #choose(select: HTMLSelectElement): void {
        const { choice = '', key = '' } = select.dataset;
        if (!isPicker(choice)) return;
        Promise.resolve(this.#pickers[choice](key, select.value)).catch((error: unknown) => {
            console.error(error);
            ui.notifications.error(localize('Errors.PickFailed'));
        });
    }

    /**
     * The feasibility panel's inputs the GM changed on it, which stay as long as the window. The others follow the run
     * (`runInputs`): a start option chosen, an Edge Point granted or spent, a party that changed.
     */
    readonly feasibilityTouched: Partial<FeasibilityInputs> = {};

    override async _onRender(context: ApplicationRenderContext, options: ApplicationRenderOptions): Promise<void> {
        await super._onRender(context, options);
        this.#keepBannersOpen();
        this.#keyboardList();
        this.#scrollNewFocusToTop();
        stampControlIds(this.id, this.element);
        const root = this.element.querySelector<HTMLElement>('.gm-estimate .pf2e-infiltrator-feasibility-mount');
        const { input, estimateDefaults } = context as GmViewContext;
        // A part render that left the estimate alone keeps the panel it drew.
        if (!root || root.childElementCount > 0 || !input || !estimateDefaults) return;
        const inputs = { ...estimateDefaults, ...this.feasibilityTouched };
        await mountFeasibilityPanel(
            root,
            { design: input.design, partyFound: input.partyFound },
            inputs,
            (key, value) => Object.assign(this.feasibilityTouched, { [key]: value }),
        );
    }

    /** The new part's controls get their ids before Foundry looks for the focused one in it (`control-ids.ts`). */
    override _preSyncPartState(
        partId: string,
        newElement: HTMLElement,
        priorElement: HTMLElement,
        state: Record<string, unknown>,
    ): void {
        stampControlIds(this.id, newElement, partId);
        super._preSyncPartState(partId, newElement, priorElement, state);
    }

    /** The success and failure banners the GM opened, so a re-render (any change to the run) keeps them open. */
    readonly openBanners = new Set<string>();

    /** Banners already listened to: a partial render leaves a banner in place, and it needs no second listener. */
    readonly #bannersHeard = new WeakSet<HTMLDetailsElement>();

    #keepBannersOpen(): void {
        for (const banner of this.element.querySelectorAll<HTMLDetailsElement>('details[data-banner]')) {
            const kind = banner.dataset.banner ?? '';
            banner.open = this.openBanners.has(kind);
            if (this.#bannersHeard.has(banner)) continue;
            this.#bannersHeard.add(banner);
            banner.addEventListener('toggle', () => {
                if (banner.open) this.openBanners.add(kind);
                else this.openBanners.delete(kind);
            });
        }
    }

    /** Lists already listened to: a render that leaves the list alone keeps its listener. */
    readonly #listsHeard = new WeakSet<HTMLElement>();

    /** The list is one tab stop, moved through with the arrow keys, by a listener on the list itself (spec 5.10). */
    #keyboardList(): void {
        const list = this.element.querySelector<HTMLElement>('nav.gm-list');
        if (!list) return;
        setListTabStop(list);
        if (this.#listsHeard.has(list)) return;
        this.#listsHeard.add(list);
        list.addEventListener('keydown', (event) => moveInList(list, event));
    }

    /** The item the pane last drew, so that a new item starts at its top rather than at the old one's scroll. */
    #paneDrawn: string | undefined;

    #scrollNewFocusToTop(): void {
        const pane = this.element.querySelector<HTMLElement>('.gm-focus');
        const drawn = this.focused && focusKeyText(this.focused);
        if (!pane || drawn === this.#paneDrawn) return;
        this.#paneDrawn = drawn;
        pane.scrollTop = 0;
    }

    override _onClose(options: object): void {
        super._onClose(options);
        openViews.delete(this.runId);
    }
}

const openViews = new Map<string, GmView>();

/**
 * Opens the GM view of a run journal, or brings its open one to the front. GMs only. A new window opens on the
 * Preparation tab while the run is preparing.
 */
export function openGmView(runEntry: JournalEntry): void {
    if (!game.user.isGM) return;
    const open = openViews.get(runEntry.id);
    const view = open ?? new GmView(runEntry.id);
    openViews.set(runEntry.id, view);
    const runPage = runPageOf(runEntry);
    const reading = runPage && currentState(runPage);
    const preparing = !open && reading?.ok && reading.view.state.phase === 'preparation';
    void view.render({ force: true, ...(preparing && { tab: 'preparation' }) });
}

/** The GM views open on this client. */
export const openGmViews = (): GmView[] => [...openViews.values()];
