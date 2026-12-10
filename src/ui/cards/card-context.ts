import { cardOf } from '../../foundry/cards';
import { localize } from '../../foundry/i18n';
import { currentState, runPageOf } from '../../foundry/run-store';
import type { RunView } from '../../foundry/run-store';
import type { CardSubject } from '../../rules/schema/card';
import { rollLabel } from '../roll-labels';
import { type CardViewer, type ObstacleCard, obstacleCard } from './obstacle-card-model';

type JournalEntryPage = foundry.documents.JournalEntryPage;

function viewer(): CardViewer {
    const character = game.user.character;
    return {
        isGm: game.user.isGM,
        ...(character && { pc: character.id }),
        hasStatistic: (statistic) => character?.skills?.[statistic] !== undefined,
    };
}

/** pf2e's enricher turns inline-check text into a working roll link (`src/module/system/text-editor.ts`). */
const enrich = (text: string, page: JournalEntryPage): Promise<string> =>
    foundry.applications.ux.TextEditor.implementation.enrichHTML(text, { relativeTo: page });

async function displayed(card: ObstacleCard, page: JournalEntryPage) {
    return {
        ...card,
        rows: await Promise.all(
            card.rows.map(async (row) => ({
                approach: row.approach,
                rolled: rollLabel(row.roll),
                difficulty: row.difficulty === 'none' ? '' : localize(`Card.Difficulty.${row.difficulty}`),
                link: row.link.kind === 'check' ? await enrich(row.link.text, page) : '',
            })),
        ),
        dcs: card.dcs?.map(({ roll, approach, dc }) => ({ rolled: rollLabel(roll), approach, dc })),
    };
}

function obstacleCardOf(card: CardSubject, view: RunView, runId: string) {
    const obstacle = view.design.obstacles.find(({ id }) => id === card.id);
    if (!obstacle) return undefined;
    return obstacleCard({
        runId,
        obstacle,
        state: view.state.obstacles[obstacle.id],
        viewer: viewer(),
        sluggify: (text) => game.pf2e.system.sluggify(text),
        label: localize('Card.Roll'),
    });
}

/** The render context of a card page: the card, or why it cannot be drawn. */
export async function cardContext(page: JournalEntryPage): Promise<ApplicationRenderContext> {
    const card = cardOf(page);
    const runEntry = page.parent;
    const runPage = runEntry ? runPageOf(runEntry) : undefined;
    if (!card || !runEntry || !runPage) return { problem: localize('Card.Unavailable') };
    const reading = currentState(runPage);
    if (!reading.ok) return { problem: localize('Card.Unavailable') };
    const model = obstacleCardOf(card, reading.view, runEntry.id);
    if (!model) return { problem: localize('Card.ElementMissing') };
    return { card: await displayed(model, page) };
}
