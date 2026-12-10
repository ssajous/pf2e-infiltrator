import { cardOf } from '../../foundry/cards';
import { localize } from '../../foundry/i18n';
import { type RunView, currentState, runPageOf } from '../../foundry/run-store';
import { stripSettings } from '../../foundry/settings';
import { NO_PARTY } from '../../rules/party';
import { type PlayerCard, type WayThrough, cardDcs, playerCard, wayLink } from '../../rules/player-cards';
import { statusStrip } from '../../rules/player-view';
import type { RollLink } from '../../rules/roll-links';
import type { CardSubject } from '../../rules/schema/card';
import type { Design } from '../../rules/schema/design';
import { rollLabel, targetLabel } from '../roll-labels';
import { CARD_KIND_TEMPLATES } from './card-kinds';
import { type CardViewer, type WayRow, stripView, wayRows } from './card-model';

type JournalEntryPage = foundry.documents.JournalEntryPage;

function viewer(): CardViewer {
    const character = game.user.character;
    return {
        isGm: game.user.isGM,
        pcs: character ? [character.id] : [],
        hasStatistic: (statistic) => character?.skills?.[statistic] !== undefined,
    };
}

const sluggify = (text: string): string => game.pf2e.system.sluggify(text);

/** pf2e's enricher turns inline-check text into a working roll link (`src/module/system/text-editor.ts`). */
const enrich = (text: string, page: JournalEntryPage): Promise<string> =>
    foundry.applications.ux.TextEditor.implementation.enrichHTML(text, { relativeTo: page });

/** The module's own How Infiltration Works text, for a design that gives none. */
const BUILT_IN_HOW_IT_WORKS = 'Card.HowItWorksText';

interface Drawing {
    page: JournalEntryPage;
    view: RunView;
    runId: string;
    viewer: CardViewer;
}

async function drawnRow(row: WayRow, page: JournalEntryPage) {
    return {
        approach: row.approach,
        rolled: rollLabel(row.roll),
        difficulty: row.difficulty === 'none' ? '' : localize(`Card.Difficulty.${row.difficulty}`),
        link: row.link.kind === 'check' ? await enrich(row.link.text, page) : '',
    };
}

/** A Ways Through table as the template draws it. */
function drawnWays(ways: WayThrough[], { page, view, runId, viewer: who }: Drawing) {
    const context = { runId, label: localize('Card.Roll'), sluggify };
    const linkOf = (way: WayThrough): RollLink | undefined => wayLink(view.design, view.state, way, context);
    return Promise.all(wayRows(ways, linkOf, who, sluggify).map((row) => drawnRow(row, page)));
}

/** Each kind of card's body, with its tables drawn. */
async function drawnBody(card: PlayerCard, drawing: Drawing): Promise<Record<string, unknown>> {
    switch (card.kind) {
        case 'obstacle':
        case 'complication':
        case 'opportunity':
            return { ...card, rows: await drawnWays(card.ways, drawing) };
        case 'objective':
            return {
                ...card,
                routes: await Promise.all(
                    card.routes.map(async (route) => ({ ...route, rows: await drawnWays(route.ways, drawing) })),
                ),
            };
        case 'preparation':
            return {
                ...card,
                activities: await Promise.all(
                    card.activities.map(async (activity) => ({
                        ...activity,
                        link: activity.uuid
                            ? await enrich(`@UUID[${activity.uuid}]{${activity.name}}`, drawing.page)
                            : '',
                        rows: await drawnWays(
                            activity.options.map(({ id, ...option }) => ({
                                element: activity.id,
                                option: id,
                                ...option,
                            })),
                            drawing,
                        ),
                    })),
                ),
            };
        case 'howItWorks':
            return { ...card, html: await enrich(card.text || localize(BUILT_IN_HOW_IT_WORKS), drawing.page) };
    }
}

/** The strip at the top of every card, as the world settings allow. */
function drawnStrip({ view, viewer: who }: Drawing) {
    const settings = stripSettings();
    const strip = statusStrip(view.design, view.state, { pcs: who.pcs }, { showVisibleAp: settings.visibleAp });
    return stripView(strip, settings, (pc) => game.actors.get(pc)?.name);
}

/** The design's name for each element whose DCs a card lists, by id. */
function nameLookup({ obstacles, complications, opportunities, preparation }: Design): (id: string) => string {
    const elements = [...obstacles, ...complications, ...opportunities, ...preparation.activities];
    const names = new Map(elements.map(({ id, name }) => [id, name]));
    return (id) => names.get(id) ?? id;
}

/** Every DC of the card, for the GM's footer only. */
function gmFooter({ view, viewer: who }: Drawing, subject: CardSubject) {
    if (!who.isGm) return undefined;
    // Two routes or activities on one card can roll the same thing, so each line names its element.
    const name = nameLookup(view.design);
    return cardDcs(view.design, view.state, subject).map(({ element, roll, approach, dc }) => ({
        element: name(element),
        rolled: rollLabel(roll),
        dcLabel: targetLabel(roll),
        approach,
        dc,
    }));
}

/** The render context of a card page: the card, or why it cannot be drawn. */
export async function cardContext(page: JournalEntryPage): Promise<ApplicationRenderContext> {
    const subject = cardOf(page);
    const runEntry = page.parent;
    const runPage = runEntry ? runPageOf(runEntry) : undefined;
    if (!subject || !runEntry || !runPage) return { problem: localize('Card.Unavailable') };
    const reading = currentState(runPage);
    if (!reading.ok) return { problem: localize('Card.Unavailable') };
    const { view } = reading;
    const drawing: Drawing = { page, view, runId: runEntry.id, viewer: viewer() };
    const party = view.party.found ? view.party.party : NO_PARTY;
    const card = playerCard(view.design, view.state, party, subject, { pcs: drawing.viewer.pcs });
    if (!card) return { problem: localize('Card.ElementMissing') };
    return {
        partial: CARD_KIND_TEMPLATES[card.kind],
        strip: drawnStrip(drawing),
        card: await drawnBody(card, drawing),
        dcs: gmFooter(drawing, subject),
    };
}
