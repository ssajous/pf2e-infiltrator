import { MODULE_ID } from '../../constants';
import { shownCards } from '../../foundry/cards';
import { readDesign } from '../../foundry/design';
import { format, localize } from '../../foundry/i18n';
import { type RunView, appendEvent, currentState, runPageOf } from '../../foundry/run-store';
import { RunPageModel } from '../../foundry/data-models';
import type { Design } from '../../rules/schema/design';
import type { EventStamp, LogEvent } from '../../rules/schema/events';
import type { Run } from '../../rules/schema/run';
import { templatePath } from '../templates';
import { GM_VIEW_ACTIONS } from './actions';
import type { GmViewInput } from './models/input';
import { PART_CONTEXTS, isPart } from './parts';

type JournalEntry = foundry.documents.JournalEntry;

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/** A part's template and the partials it uses. */
const part = (name: string, partials: string[] = []): HandlebarsTemplatePart => ({
    template: templatePath(`gm-view/${name}.hbs`),
    templates: partials.map((partial) => templatePath(`gm-view/${partial}.hbs`)),
    scrollable: [''],
});

/** The render context: what every part is drawn from, or why the run cannot be drawn. */
interface GmViewContext extends ApplicationRenderContext {
    input?: GmViewInput;
    problem?: string;
}

/**
 * The GM's window on one run (spec section 10): a top strip, and two columns that scroll on their own. Every part is
 * drawn from the run's replayed state, so the window only ever re-renders: the hooks in `refresh.ts` call `render`
 * whenever the run, its design or the party changes on this client.
 */
export class GmView extends HandlebarsApplicationMixin(ApplicationV2) {
    static override DEFAULT_OPTIONS: ApplicationOptions<GmView> = {
        classes: [MODULE_ID, 'gm-view'],
        window: { icon: 'fa-solid fa-user-secret', resizable: true },
        position: { width: 1200, height: 780 },
        actions: GM_VIEW_ACTIONS,
    };

    // The run tab. The Preparation tab arrives in a later task as parts of its own, switched by ApplicationV2's tabs.
    static override PARTS = {
        strip: part('strip', ['track']),
        left: part('left', ['objective', 'obstacle', 'options', 'degrees', 'opportunity']),
        right: part('right', ['attention', 'options', 'degrees', 'log']),
    };

    /** The run journal's id. Documents are looked up on every use, since a re-import replaces pages. */
    readonly runId: string;

    /** The PC the GM picked on an individual obstacle or an every-PC complication. It lives as long as the window. */
    readonly pickedPcs = new Map<string, string>();

    /** The option the GM named for the next result on an obstacle. A result uses it up. */
    readonly namedOptions = new Map<string, string>();

    constructor(runId: string) {
        super({ id: `${MODULE_ID}-gm-view-${runId}` });
        this.runId = runId;
    }

    get runEntry(): JournalEntry | undefined {
        return game.journal.get(this.runId);
    }

    get runPage() {
        return this.runEntry && runPageOf(this.runEntry);
    }

    override get title(): string {
        return format('GmView.Title', { run: this.runEntry?.name ?? '' });
    }

    /** The stored run, without replaying it. */
    get run(): Run | undefined {
        const system = this.runPage?.system;
        if (!(system instanceof RunPageModel)) return undefined;
        const parsed = system.parsed;
        return parsed.ok ? parsed.run : undefined;
    }

    /** The design the run plays, without replaying the run. */
    get design(): Design | undefined {
        const run = this.run;
        const reading = run && readDesign(run.designId);
        return reading?.ok ? reading.design : undefined;
    }

    /** Appends an event to the run's log. `alongside` changes other stored fields in the same update. */
    async append(build: (stamp: EventStamp) => LogEvent, alongside: Partial<Pick<Run, 'hasActed'>> = {}) {
        const runPage = this.runPage;
        if (runPage) await appendEvent(runPage, build, alongside);
    }

    #inputOf(view: RunView): GmViewInput {
        const { party } = view;
        return {
            design: view.design,
            state: view.state,
            members: party.found ? party.party.members : [],
            partyFound: party.found,
            shown: this.runEntry ? shownCards(this.runEntry) : [],
            pickedPcs: this.pickedPcs,
            namedOptions: this.namedOptions,
            hasActed: view.run.hasActed,
        };
    }

    override async _prepareContext(options: ApplicationRenderOptions): Promise<GmViewContext> {
        const context = await super._prepareContext(options);
        const runPage = this.runPage;
        const reading = runPage && currentState(runPage);
        if (!reading?.ok) return { ...context, problem: localize('GmView.WindowUnavailable') };
        return { ...context, input: this.#inputOf(reading.view) };
    }

    override async _preparePartContext(
        partId: string,
        context: GmViewContext,
        options: ApplicationRenderOptions,
    ): Promise<ApplicationRenderContext> {
        const partContext = await super._preparePartContext(partId, context, options);
        if (!context.input || !isPart(partId)) return partContext;
        return { ...partContext, ...(await PART_CONTEXTS[partId](context.input)) };
    }

    override _onClose(options: object): void {
        super._onClose(options);
        openViews.delete(this.runId);
    }
}

const openViews = new Map<string, GmView>();

/** Opens the GM view of a run journal, or brings its open one to the front. GMs only. */
export function openGmView(runEntry: JournalEntry): void {
    if (!game.user.isGM) return;
    const view = openViews.get(runEntry.id) ?? new GmView(runEntry.id);
    openViews.set(runEntry.id, view);
    void view.render({ force: true });
}

/** The GM views open on this client. */
export const openGmViews = (): GmView[] => [...openViews.values()];
