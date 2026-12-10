import type { DcAdjustment } from '../dc-table';
import type { Degree } from '../schema/common';
import type { EdgePoint } from '../schema/edge-points';

/** The kinds a converted grant can have: a leaky one needs an amount the source does not give. */
export type EdgePointKind = Exclude<EdgePoint['kind'], 'leaky'>;

/** What the source had where the design has no home for it, as the event or an element of it wrote it. */
type CarriedText = 'premise' | 'gmNotes' | 'background' | 'description';

/**
 * The data each note carries. A note says what the converter could not carry over, or carried over by an assumption
 * of its own, so the importer can tell the GM what to look at. The Foundry layer words it from the code and data.
 */
interface NoteData {
    /** The source id was not a valid design id, or was taken, so the element got `to` instead. */
    idChanged: { from: string; to: string };
    /**
     * The source has no failure threshold. Its highest breakpoint became `failAt`, and its text the failure text. Its
     * DC increase, which a failure threshold has no use for, is kept here.
     */
    failAtFromHighestBreakpoint: { breakpoint: string; failAt: number; dcIncrease: number | null };
    /** The source has no breakpoint to fail at, so `failAt` is twice the IP of every obstacle, the core rule. */
    failAtFromIp: { failAt: number; ip: number };
    /** The source track starts above 0, so a band from 0 was added below its first breakpoint. */
    startBandAdded: { band: string };
    /** Breakpoints have no name. Each band is named by the AP it starts at, until the GM names it. */
    bandsNamedByAp: { bands: string[] };
    /**
     * The module can reveal a breakpoint's text to players (`playerHidden`: by itself once the Awareness Points reach
     * it, with its setting for that, or when the GM unhides it). The design keeps it as these bands' GM text only, and
     * leaves their player text for the GM to write.
     */
    breakpointTextGmOnly: { bands: string[] };
    /** The text is one of the source module's translation keys, which only that module can turn into words. */
    translationKey: { key: string };
    /** The source has no rule for completing an objective. These complete when every obstacle is overcome. */
    objectivesCompleteWhenAllOvercome: { objectives: string[] };
    /** The source adds no AP at the end of a round by itself. The design starts with the core clock of 1 AP a round. */
    coreClockAssumed: Record<string, never>;
    /** The GM had hidden the obstacle from players. The design has no such switch: its card shows when shown. */
    obstacleHidden: Record<string, never>;
    /** A check's label, which the design has no field for. */
    labelNotCarried: { option: string; label: string };
    /**
     * Level-based DCs follow the party's level in the design. The module showed the GM the DC for the highest level
     * among the party's members, and each player the DC for their own character's level (`getSelfDC`).
     */
    levelDcFromPartyLevel: Record<string, never>;
    /**
     * The source does not say who rolls against a complication or whom it blocks, so the design's defaults apply.
     * Noted for a complication that has a check; without one nobody rolls.
     */
    complicationRollersAssumed: { rollers: 'onePc'; blocks: 'rollers' };
    /** The source lets the GM pick the DC adjustment at the table. The design takes the easiest of `choices`. */
    dcAdjustmentChosen: { option: string; chosen: DcAdjustment; choices: DcAdjustment[] };
    /** A check in the source with nothing to roll, left out. `check` and `skill` are its source ids. */
    checkWithoutStatistic: { check: string; skill: string };
    /** A check whose statistic the design does not know, left out. */
    unknownStatistic: { check: string; skill: string; statistic: string };
    /** An action rolled with a named statistic. The design rolls the action without it. */
    actionStatisticDropped: { option: string; statistic: string };
    /**
     * A complication with IP earns the core result's AP by itself in the design, so of the AP the source gave this
     * result only what is beyond `coreAp` is added.
     */
    apCountedByCoreResult: { degree: Degree; sourceAp: number; coreAp: number };
    /** A complication without a check had several results in use. It resolves by the GM's word, with no effects. */
    resultsWithoutCheck: { degrees: Degree[] };
    /** The source trigger is free text. It heads the GM text, and the complication waits for the GM's button. */
    triggerAsText: { text: string };
    /** A source opportunity has no check or results. It became one the GM resolves by hand, as often as needed. */
    opportunityResolvedByGm: Record<string, never>;
    /**
     * The module records an Edge Point for every outcome of an activity, whatever it was. The design grants one of
     * `kind`, or none when `kind` is null. `basis` says where that came from: `coreActivity`, the result GM Core gives
     * the module's own copy of a core preparation activity, known by its id; or `shownDegree`, an assumption, a good
     * one for a success and a dud for a faked one, which the GM should check.
     */
    edgePointGrantInferred: {
        degree: Degree;
        kind: EdgePointKind | null;
        basis: 'coreActivity' | 'shownDegree';
    };
    /** Preparation was switched off in the source, so its activities were left out. */
    preparationNotUsed: { activities: number };
    /** Text the design has no field for. */
    textNotCarried: { field: CarriedText; text: string };
    /** The export carried a run in progress, which the design does not hold. */
    liveProgressIgnored: {
        started: boolean;
        awarenessPoints: number;
        hiddenAwarenessPoints: number;
        infiltrationPoints: number;
        outcomes: number;
        edgePoints: number;
    };
}

type NoteCode = keyof NoteData;

/** `elementId` is the design element the note is about. Without one, the note is about the event as a whole. */
export type ConversionNote = {
    [Code in NoteCode]: { code: Code; elementId?: string; data: NoteData[Code] };
}[NoteCode];

/** Where a conversion writes its notes. */
export type Notes = ConversionNote[];

export function note<Code extends NoteCode>(code: Code, elementId: string | undefined, data: NoteData[Code]) {
    return (elementId === undefined ? { code, data } : { code, elementId, data }) as ConversionNote;
}
