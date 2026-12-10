// The example design with a secret planted in every GM-only text, DC and hidden amount, and a run that holds every
// kind of secret. The projection tests try to get one of these through to a player.
import { readFileSync } from 'node:fs';
import { withGrantSnapshot } from '../../src/rules/grants';
import { reduce } from '../../src/rules/reducer';
import type { Design, DesignInput } from '../../src/rules/schema/design';
import type { Log } from '../../src/rules/schema/run';
import { design as designOf } from './helpers';
import { type Step, edgePointGrant, endRound, partyOf, preparationResult, start, timerStart } from './reducer/helpers';

export const party = partyOf(4, 5);
export const everyone = { pcs: ['pc1', 'pc2', 'pc3', 'pc4'] };
export const nobody = { pcs: [] };
export const shown = { showVisibleAp: true };
export const notShown = { showVisibleAp: false };

export function logOf(design: Design, ...steps: Step[]): Log {
    return steps.reduce<Log>((log, step, index) => {
        const id = `e${index + 1}`;
        const event = step({ id, seq: index + 1, time: 1000 + index, user: 'gm' });
        return { ...log, [id]: withGrantSnapshot(design, party, log, event) };
    }, {});
}
export const play = (design: Design, ...steps: Step[]) => reduce(design, party, logOf(design, ...steps));

export const SECRET = 'ZZSECRET';
/** Numbers that appear nowhere else, so that finding one in the output means a secret number got through. */
export const SECRET_DC = 90417;
export const SECRET_HIDDEN_AP = 70913;
const GM_ONLY_TEXT = new Set(['gmText', 'gmTruth', 'successText', 'twists', 'payoff']);

/** The example design with a marker in every GM-only text, a telltale number in every DC and hidden amount. */
export function plantSecrets(value: unknown, key = ''): unknown {
    if (typeof value === 'string') return GM_ONLY_TEXT.has(key) ? `${SECRET} ${key}` : value;
    if (Array.isArray(value)) return value.map((item) => plantSecrets(item, key));
    if (typeof value !== 'object' || value === null) return value;
    const node = value as Record<string, unknown>;
    if (key === 'dc') return { kind: 'fixed', value: SECRET_DC };
    if (key === 'hiddenAp') return { ...node, amount: SECRET_HIDDEN_AP };
    if (node.kind === 'ap' && node.pool === 'hidden') return { ...node, amount: SECRET_HIDDEN_AP };
    return Object.fromEntries(Object.entries(node).map(([name, child]) => [name, plantSecrets(child, name)]));
}

export const journal = JSON.parse(
    readFileSync(new URL('../../examples/example-infiltration.json', import.meta.url), 'utf8'),
);
const planted = plantSecrets(journal.pages[0].system) as DesignInput;
// One activity is hidden, the library ids carry the marker, and every option has a DC to give away.
planted.preparation!.activities![3] = {
    ...planted.preparation!.activities![3],
    hidden: true,
    name: `${SECRET} hidden activity`,
};
export const example = designOf({
    ...planted,
    edgeLibrary: planted.edgeLibrary!.map((entry) => ({ ...entry, id: `zzsecret-${entry.id}` })),
    preparation: JSON.parse(JSON.stringify(planted.preparation).replaceAll('"edgePoint":"', '"edgePoint":"zzsecret-')),
});

export const prepared = [
    preparationResult({ activity: 'gain-contact', degree: 'success', pc: 'pc1' }),
    preparationResult({ activity: 'bribe-contact', degree: 'criticalFailure', pc: 'pc2' }),
    preparationResult({ activity: 'forge-documents', degree: 'failure', pc: 'pc3' }),
    preparationResult({ activity: 'scout-location', degree: 'criticalFailure', pc: 'pc4' }),
    preparationResult({ activity: 'gossip', degree: 'criticalFailure', pc: 'pc1' }),
];
export const underway = [
    ...prepared,
    start('quiet-night'),
    edgePointGrant({
        name: 'Loose Lips',
        playerText: 'He knows a way',
        gmTruth: `${SECRET} he talks`,
        kind: 'leaky',
        hiddenAp: { amount: SECRET_HIDDEN_AP, when: 'spent' },
    }),
    timerStart('watch-sergeant'),
    timerStart('ledger-moved'),
    endRound(),
];
