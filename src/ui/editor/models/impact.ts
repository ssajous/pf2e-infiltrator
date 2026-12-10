import type { RunImpact } from '../../../rules/editing';
import { type EditorWords, UI } from './words';

/** One run of the design, and what it would lose by the edit. */
export interface RunLoss {
    name: string;
    impact: RunImpact;
}

export interface ImpactModel {
    runs: { name: string; lines: string[] }[];
}

const IMPACT = `${UI}.Impact`;

const listed = (values: string[]): string => [...new Set(values)].join(', ');

/** Events that would point at nothing, now or once redone, under the words for each. */
function pointingAtNothing(events: RunImpact['orphaned'], key: string, words: EditorWords): string[] {
    if (events.length === 0) return [];
    const ids = listed(events.map(({ missing }) => missing.id));
    return [words.format(`${IMPACT}.${key}`, { count: events.length, ids })];
}

function linesOf({ orphaned, orphanedIfRedone, forgottenOptions }: RunImpact, words: EditorWords): string[] {
    const lines = [
        ...pointingAtNothing(orphaned, 'Orphaned', words),
        ...pointingAtNothing(orphanedIfRedone, 'OrphanedIfRedone', words),
    ];
    if (forgottenOptions.length > 0) {
        const options = listed(forgottenOptions.map(({ element, option }) => `${element}: ${option}`));
        lines.push(words.format(`${IMPACT}.Forgotten`, { count: forgottenOptions.length, options }));
    }
    return lines.length > 0 ? lines : [words.text(`${IMPACT}.Nothing`)];
}

/** What each run of the design would lose by a rename or a removal, in words, for the GM to confirm. */
export function impactModel(losses: RunLoss[], words: EditorWords): ImpactModel {
    return { runs: losses.map(({ name, impact }) => ({ name, lines: linesOf(impact, words) })) };
}
