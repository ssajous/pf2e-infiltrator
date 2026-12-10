// The example design and a run of it that is well underway, for the tests of what players are shown. One of its
// activities is hidden, which the example itself has none of.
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

function logOf(design: Design, ...steps: Step[]): Log {
    return steps.reduce<Log>((log, step, index) => {
        const id = `e${index + 1}`;
        const event = step({ id, seq: index + 1, time: 1000 + index, user: 'gm' });
        return { ...log, [id]: withGrantSnapshot(design, party, log, event) };
    }, {});
}
export const play = (design: Design, ...steps: Step[]) => reduce(design, party, logOf(design, ...steps));

export const journal = JSON.parse(
    readFileSync(new URL('../../examples/example-infiltration.json', import.meta.url), 'utf8'),
);
const HIDDEN_ACTIVITY = 'gossip';
const written = journal.pages[0].system as DesignInput;
export const example = designOf({
    ...written,
    preparation: {
        ...written.preparation,
        activities: written.preparation!.activities!.map((activity) =>
            activity.id === HIDDEN_ACTIVITY ? { ...activity, hidden: true } : activity,
        ),
    },
});

const prepared = [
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
        gmTruth: 'He talks',
        kind: 'leaky',
        hiddenAp: { amount: 3, when: 'spent' },
    }),
    timerStart('watch-sergeant'),
    timerStart('ledger-moved'),
    endRound(),
];
