import { MODULE_ID } from '../../constants';
import { hideCard, showCard, shownCards } from '../../foundry/cards';
import { format, localize } from '../../foundry/i18n';
import { type RunView, appendEvent, currentState, runPageOf, setUndone } from '../../foundry/run-store';
import { adjustApEvent, adjustIpEvent, endRoundEvent, resultEvent } from '../../rules/events';
import { degreeSchema } from '../../rules/schema/common';
import { apPoolSchema } from '../../rules/schema/effects';
import type { CardSubject } from '../../rules/schema/card';
import { templatePath } from '../templates';
import { type GmViewInput, logModel, objectivesModel, statusModel } from './model';
import { describeEvent } from './log-text';

type JournalEntry = foundry.documents.JournalEntry;

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

const DEGREES = degreeSchema.options;

const obstacleCard = (id: string): CardSubject => ({ kind: 'obstacle', id });

/** A data attribute of the clicked control. A missing one reads as an empty string. */
const dataOf = (target: HTMLElement, key: string): string => target.dataset[key] ?? '';

/**
 * The GM's window on one run. Every part is drawn from the run's replayed state, so it only ever re-renders: the
 * hooks in `refresh.ts` call `render` whenever the run, its design or the party changes on this client.
 */
export class GmView extends HandlebarsApplicationMixin(ApplicationV2) {
    static override DEFAULT_OPTIONS: ApplicationOptions = {
        classes: [MODULE_ID, 'gm-view'],
        window: { icon: 'fa-solid fa-user-secret', resizable: true },
        position: { width: 760, height: 820 },
        actions: {
            endRound: GmView.#endRound,
            adjustAp: GmView.#adjustAp,
            adjustIp: GmView.#adjustIp,
            result: GmView.#result,
            pickPc: GmView.#pickPc,
            showCard: GmView.#showCard,
            hideCard: GmView.#hideCard,
            setUndone: GmView.#setUndone,
        },
    };

    static override PARTS = {
        status: { template: templatePath('gm-view/status.hbs') },
        objectives: {
            template: templatePath('gm-view/objectives.hbs'),
            templates: [templatePath('gm-view/obstacle.hbs')],
            scrollable: [''],
        },
        log: { template: templatePath('gm-view/log.hbs'), scrollable: [''] },
    };

    /** The run journal's id. Documents are looked up on every render, since a re-import replaces pages. */
    readonly runId: string;

    /** The PC the GM picked on each individual obstacle. It lives as long as the window. */
    readonly #pickedPcs = new Map<string, string>();

    /** What the render in progress draws, from `_prepareContext` to the parts. */
    #input: GmViewInput | undefined;

    constructor(runId: string) {
        super({ id: `${MODULE_ID}-gm-view-${runId}` });
        this.runId = runId;
    }

    get runEntry(): JournalEntry | undefined {
        return game.journal.get(this.runId);
    }

    override get title(): string {
        return format('GmView.Title', { run: this.runEntry?.name ?? '' });
    }

    /** The run as it is now, or undefined while it cannot be read. */
    get view(): RunView | undefined {
        const runPage = this.runEntry && runPageOf(this.runEntry);
        const reading = runPage && currentState(runPage);
        return reading?.ok ? reading.view : undefined;
    }

    #inputOf(view: RunView): GmViewInput {
        const { party } = view;
        return {
            design: view.design,
            state: view.state,
            members: party.found ? party.party.members : [],
            partyFound: party.found,
            shown: this.runEntry ? shownCards(this.runEntry) : [],
            pickedPcs: this.#pickedPcs,
        };
    }

    override async _prepareContext(options: ApplicationRenderOptions): Promise<ApplicationRenderContext> {
        const context = await super._prepareContext(options);
        const view = this.view;
        this.#input = view && this.#inputOf(view);
        return this.#input ? context : { ...context, problem: localize('GmView.Unavailable') };
    }

    override async _preparePartContext(
        partId: string,
        context: ApplicationRenderContext,
        options: ApplicationRenderOptions,
    ): Promise<ApplicationRenderContext> {
        const partContext = await super._preparePartContext(partId, context, options);
        const input = this.#input;
        if (!input || !isPart(partId)) return partContext;
        return { ...partContext, ...PART_CONTEXTS[partId](input) };
    }

    override _onClose(options: object): void {
        super._onClose(options);
        openViews.delete(this.runId);
    }

    #runPage() {
        return this.runEntry && runPageOf(this.runEntry);
    }

    static async #endRound(this: GmView): Promise<void> {
        const runPage = this.#runPage();
        if (runPage) await appendEvent(runPage, endRoundEvent);
    }

    static async #adjustAp(this: GmView, _event: PointerEvent, target: HTMLElement): Promise<void> {
        const runPage = this.#runPage();
        const pool = apPoolSchema.parse(dataOf(target, 'pool'));
        const amount = Number(dataOf(target, 'amount'));
        if (runPage) await appendEvent(runPage, (stamp) => adjustApEvent(stamp, pool, amount));
    }

    /** An individual obstacle needs a PC picked first: its IP and results belong to one PC. */
    #pcFor(obstacle: string): { ok: boolean; pc?: string } {
        const individual = this.view?.design.obstacles.find(({ id }) => id === obstacle)?.scope === 'individual';
        if (!individual) return { ok: true };
        const pc = this.#pickedPcs.get(obstacle);
        if (pc === undefined) ui.notifications.warn(localize('GmView.PickPcFirst'));
        return { ok: pc !== undefined, pc };
    }

    static async #adjustIp(this: GmView, _event: PointerEvent, target: HTMLElement): Promise<void> {
        const runPage = this.#runPage();
        const obstacle = dataOf(target, 'obstacle');
        const { ok, pc } = this.#pcFor(obstacle);
        const amount = Number(dataOf(target, 'amount'));
        if (runPage && ok) await appendEvent(runPage, (stamp) => adjustIpEvent(stamp, { obstacle, amount, pc }));
    }

    static async #result(this: GmView, _event: PointerEvent, target: HTMLElement): Promise<void> {
        const runPage = this.#runPage();
        const obstacle = dataOf(target, 'obstacle');
        const { ok, pc } = this.#pcFor(obstacle);
        const degree = degreeSchema.parse(dataOf(target, 'degree'));
        if (runPage && ok) await appendEvent(runPage, (stamp) => resultEvent(stamp, { target: obstacle, degree, pc }));
    }

    static async #pickPc(this: GmView, _event: PointerEvent, target: HTMLElement): Promise<void> {
        const obstacle = dataOf(target, 'obstacle');
        const pc = dataOf(target, 'pc');
        if (this.#pickedPcs.get(obstacle) === pc) this.#pickedPcs.delete(obstacle);
        else this.#pickedPcs.set(obstacle, pc);
        await this.render({ parts: ['objectives'] });
    }

    static async #showCard(this: GmView, _event: PointerEvent, target: HTMLElement): Promise<void> {
        const obstacle = this.view?.design.obstacles.find(({ id }) => id === dataOf(target, 'obstacle'));
        if (this.runEntry && obstacle) await showCard(this.runEntry, obstacleCard(obstacle.id), obstacle.name);
    }

    static async #hideCard(this: GmView, _event: PointerEvent, target: HTMLElement): Promise<void> {
        if (this.runEntry) await hideCard(this.runEntry, obstacleCard(dataOf(target, 'obstacle')));
    }

    static async #setUndone(this: GmView, _event: PointerEvent, target: HTMLElement): Promise<void> {
        const runPage = this.#runPage();
        if (runPage) await setUndone(runPage, dataOf(target, 'event'), dataOf(target, 'undone') === 'true');
    }
}

/** What each part renders with, built from the run. A new part is one more entry and one more template. */
const PART_CONTEXTS: Record<keyof typeof GmView.PARTS, (input: GmViewInput) => ApplicationRenderContext> = {
    status: (input) => {
        const status = statusModel(input);
        const pools = apPoolSchema.options.map((pool) => ({
            pool,
            label: localize(`GmView.Pool.${pool}`),
            value: status.ap[pool],
        }));
        return { status, pools };
    },
    objectives: (input) => ({
        objectives: objectivesModel(input).map((objective) => ({
            ...objective,
            obstacles: objective.obstacles.map((obstacle) => ({
                ...obstacle,
                statusLabel: localize(`GmView.Status.${obstacle.status}`),
            })),
        })),
        degrees: DEGREES.map((degree) => ({ degree, label: localize(`Degree.${degree}`) })),
    }),
    log: (input) => ({
        entries: logModel(input).map((row) => ({ ...row, text: describeEvent(row) })),
    }),
};

const isPart = (partId: string): partId is keyof typeof PART_CONTEXTS => partId in PART_CONTEXTS;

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
