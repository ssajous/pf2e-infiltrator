import { readFileSync } from 'node:fs';
import { migrateDesign } from '../../../src/rules/migrations';
import { reduce } from '../../../src/rules/reducer';
import type { RunState } from '../../../src/rules/reducer/state';
import { type Design, parseDesign } from '../../../src/rules/schema/design';
import type { GmViewInput } from '../../../src/ui/gm-view/models/input';
import { type Step, logOf, partyOf } from '../../rules/reducer/helpers';

const journal = JSON.parse(
    readFileSync(new URL('../../../examples/example-infiltration.json', import.meta.url), 'utf8'),
);
const parsed = parseDesign(migrateDesign(journal.pages[0].system));
if (!parsed.ok) throw new Error(`the example design does not parse: ${JSON.stringify(parsed.errors)}`);

/** The example design: the GM view's parts are tested against a design that uses every feature. */
export const example: Design = parsed.design;

/** Four PCs of level 5 (`pc1` to `pc4`), whose level-based DC is 20. */
export const party = partyOf(4, 5);

export const run = (...steps: Step[]): RunState => reduce(example, party, logOf(...steps));

export function inputOf(state: RunState, extra: Partial<GmViewInput> = {}): GmViewInput {
    return {
        design: example,
        state,
        members: party.members,
        partyFound: true,
        shown: [],
        players: [
            { id: 'user1', name: 'Player One' },
            { id: 'user2', name: 'Player Two' },
        ],
        showTargets: new Map(),
        pickedPcs: new Map(),
        namedOptions: new Map(),
        hasActed: [],
        groupSuccesses: new Map(),
        libraryHolders: new Map(),
        followUpTargets: new Map(),
        followedUp: new Set(),
        layout: 'focus',
        collapsedToggles: new Set(),
        ...extra,
    };
}
