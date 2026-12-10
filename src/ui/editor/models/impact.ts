import type { RunImpact } from '../../../rules/editing';
import { type EditorWords, UI } from './words';

/** One run of the design, and what it would lose by the edit. */
export interface RunLoss {
    name: string;
    impact: RunImpact;
}

export interface ImpactModel {
    runs: { name: string; lines: string[] }[];
    /** Whether any run would lose something its log records. */
    loses: boolean;
}

const IMPACT = `${UI}.Impact`;

const listed = (values: string[]): string => [...new Set(values)].join(', ');

function linesOf({ orphaned, forgottenOptions }: RunImpact, words: EditorWords): string[] {
    const lines: string[] = [];
    if (orphaned.length > 0) {
        const ids = listed(orphaned.map(({ missing }) => missing.id));
        lines.push(words.format(`${IMPACT}.Orphaned`, { count: orphaned.length, ids }));
    }
    if (forgottenOptions.length > 0) {
        const options = listed(forgottenOptions.map(({ element, option }) => `${element}: ${option}`));
        lines.push(words.format(`${IMPACT}.Forgotten`, { count: forgottenOptions.length, options }));
    }
    return lines.length > 0 ? lines : [words.text(`${IMPACT}.Nothing`)];
}

const losesAnything = ({ orphaned, forgottenOptions }: RunImpact): boolean =>
    orphaned.length > 0 || forgottenOptions.length > 0;

/** What each run of the design would lose by a rename or a removal, in words, for the GM to confirm. */
export function impactModel(losses: RunLoss[], words: EditorWords): ImpactModel {
    return {
        runs: losses.map(({ name, impact }) => ({ name, lines: linesOf(impact, words) })),
        loses: losses.some(({ impact }) => losesAnything(impact)),
    };
}
