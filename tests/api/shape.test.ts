import { describe, expectTypeOf, it } from 'vitest';
import type { InfiltratorApi } from '../../src/api/api';

// The macro API's calls, pinned at compile time: removing or renaming one fails `npm run typecheck`.
type Calls =
    | 'openGmView'
    | 'startRun'
    | 'beginInfiltration'
    | 'endRound'
    | 'addAp'
    | 'jump'
    | 'applyResult'
    | 'grantEdgePoint'
    | 'showCard'
    | 'undo'
    | 'state'
    | 'checkDesign'
    | 'startTimer'
    | 'convertSubsystemsExport'
    | 'importSubsystemsExport'
    | 'estimateFeasibility'
    | 'designSchema'
    | 'createDesignJournal'
    | 'createStarterDesign';

describe('the macro API', () => {
    it('has exactly the calls spec section 13 and the import workflow need', () => {
        expectTypeOf<keyof InfiltratorApi>().toEqualTypeOf<Calls>();
    });

    it('resolves the appended event id where a call writes one event, and whether a result took effect', () => {
        expectTypeOf<ReturnType<InfiltratorApi['endRound']>>().toEqualTypeOf<Promise<string>>();
        expectTypeOf<ReturnType<InfiltratorApi['applyResult']>>().toEqualTypeOf<
            Promise<{ eventId: string; tookEffect: boolean }>
        >();
        expectTypeOf<ReturnType<InfiltratorApi['grantEdgePoint']>>().toEqualTypeOf<Promise<string>>();
        // An undo says whether it changed anything: undoing an undone event changes nothing and is no failure.
        expectTypeOf<ReturnType<InfiltratorApi['undo']>>().toEqualTypeOf<Promise<{ changed: boolean }>>();
    });
});
