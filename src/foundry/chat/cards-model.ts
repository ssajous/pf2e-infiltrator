// Which chat cards an event posts (spec section 11), worked out without Foundry so that it can be tested. Each kind of
// card is one entry of `CARD_KINDS`; the Foundry layer only renders and creates the messages.
import type { LogEntry, RunState } from '../../rules/reducer/state';
import { playerEdgePoint, shownPreparationResult } from '../../rules/player-view';
import { resultFor } from '../../rules/results';
import type { Design } from '../../rules/schema/design';

/** Public cards go to everyone; GM cards are whispered to the GMs. */
type Audience = 'public' | 'gm';

/**
 * One chat card. `data` fills the card's heading from the language file; `text` is the design's own text for that
 * audience (a `playerText` on a public card, a `gmText` on a GM card), empty when the design has none.
 */
export interface ChatCard {
    audience: Audience;
    kind: ChatCardKind | ShownCardKind;
    data: Record<string, string | number>;
    text: string;
    /** For a public card meant for chosen players only: their user ids. The GMs see it too. */
    whisper?: string[];
    /** For a public card meant for the players of these PCs only (the Foundry layer finds the users). */
    whisperPcs?: string[];
    /** The heading's key under the kind, when not the audience: a variant of the card's wording. */
    heading?: string;
}

/** What a card rule reads: the run before and after the event, the event's own entry, and the design. */
interface CardContext {
    design: Design;
    before: RunState;
    after: RunState;
    entry: LogEntry;
}

type CardRule = (context: CardContext) => ChatCard[];

const card = (audience: Audience, kind: ChatCardKind, data: ChatCard['data'], text: string): ChatCard => ({
    audience,
    kind,
    data,
    text,
});

const bandIndex = (design: Design, band: string | undefined): number =>
    design.awareness.bands.findIndex(({ id }) => id === band);

/**
 * Players see a band by its name and its player text: the band is what they are told (spec section 8). A band the GM
 * lowered by hand (a correction to the AP) is told to the GMs only, and so is any band change while the run prepares
 * (spec sections 8 and 11): hidden AP from a secret result must not tell players how it went. When the infiltration
 * begins, players are told the band in force, unless it is the first. The GM card also carries the text of the band's
 * threshold the run landed on, which gets no card of its own when it is the band's first.
 */
function bandChanged({ design, before, after, entry }: CardContext): ChatCard[] {
    const band = design.awareness.bands.find(({ id }) => id === after.awareness.band);
    if (!band) return [];
    // The infiltration begins: players learn the band in force, unless it is the first, whatever preparation did.
    const begins = before.phase === 'preparation' && after.phase === 'infiltration';
    if (before.awareness.band === after.awareness.band)
        return begins && bandIndex(design, band.id) > 0
            ? [card('public', 'bandChanged', { band: band.name }, band.playerText)]
            : [];
    const loweredByHand =
        entry.event.kind === 'adjustAp' &&
        bandIndex(design, after.awareness.band) < bandIndex(design, before.awareness.band);
    const threshold = band.thresholds.find(({ id }) => id === after.awareness.threshold);
    const gmText = [band.gmText, threshold?.id === band.thresholds[0]?.id ? threshold?.gmText : undefined]
        .filter(Boolean)
        .join(' ');
    const gm = card(
        'gm',
        'bandChanged',
        { band: band.name, total: after.ap.total, hidden: after.ap.hidden, dcIncrease: after.awareness.dcIncrease },
        gmText,
    );
    // During preparation the infiltration has not begun: a band change, from secret preparation AP, is the GMs' alone.
    const toGmsOnly = loweredByHand || after.phase === 'preparation';
    return toGmsOnly ? [gm] : [card('public', 'bandChanged', { band: band.name }, band.playerText), gm];
}

const trackIndex = ({ awareness }: RunState): number =>
    awareness.threshold === undefined ? -1 : awareness.track.findIndex(({ id }) => id === awareness.threshold);

/**
 * A threshold reached on the way up changes nothing players are told, so only the GM hears of it, with its DC
 * increase and its text. Falling back to a lower one is no news. A band's first threshold is told on the band's card.
 */
function thresholdCrossed({ design, before, after }: CardContext): ChatCard[] {
    const { threshold, band, dcIncrease } = after.awareness;
    if (threshold === undefined || trackIndex(after) <= trackIndex(before)) return [];
    const designBand = design.awareness.bands.find(({ id }) => id === band);
    const reached = designBand?.thresholds.find(({ id }) => id === threshold);
    // A band's first threshold is told with the band itself.
    if (band !== before.awareness.band && designBand?.thresholds[0]?.id === threshold) return [];
    const step = after.awareness.track.find(({ id }) => id === threshold);
    const data = { band: designBand?.name ?? '', from: step?.from ?? 0, dcIncrease };
    return [card('gm', 'thresholdCrossed', data, reached?.gmText ?? '')];
}

/** A new round, with how long a round is in the fiction (the design's `round`) when the design says. */
function roundEnded({ design, before, after }: CardContext): ChatCard[] {
    if (after.round <= before.round) return [];
    const length = design.round;
    const withLength = (shown: ChatCard): ChatCard =>
        length ? { ...shown, data: { ...shown.data, length }, heading: `${shown.audience}WithLength` } : shown;
    return [
        withLength(card('public', 'roundEnded', { round: after.round }, '')),
        withLength(
            card('gm', 'roundEnded', { round: after.round, total: after.ap.total, hidden: after.ap.hidden }, ''),
        ),
    ];
}

/**
 * A timer is announced to players only when the design gives it player text, and only by that text under a fixed
 * heading: its name is the GM's wording (spec section 9).
 */
function timerCards(change: 'timerStarted' | 'timerFired'): CardRule {
    return ({ design, entry }) =>
        entry.changes.flatMap((item) => {
            if (item.kind !== change) return [];
            const timer = design.timers.find(({ id }) => id === item.timer);
            if (!timer) return [];
            const gm = card('gm', change, { timer: timer.name, rounds: timer.rounds }, timer.gmText);
            return timer.playerText ? [card('public', change, {}, timer.playerText), gm] : [gm];
        });
}

/** Failure and success are announced to players only with the design's player text for them. */
function outcomeCards(outcome: 'failed' | 'succeeded'): CardRule {
    return ({ design, before, after }) => {
        if (before[outcome] || !after[outcome]) return [];
        const texts = outcome === 'failed' ? design.awareness.failure : design.success;
        const gm = card('gm', outcome, {}, texts.gmText);
        return texts.playerText ? [card('public', outcome, {}, texts.playerText), gm] : [gm];
    };
}

/**
 * A spent Edge Point, as players see it: a poisoned one looks like a good one. The GM is told what it really is.
 */
function edgePointSpent({ after, entry }: CardContext): ChatCard[] {
    return entry.changes.flatMap((change) => {
        if (change.kind !== 'edgePointSpent') return [];
        const held = after.edgePoints.find(({ id }) => id === change.edgePoint);
        if (!held) return [];
        const { name, playerText, gmTruth, kind } = held.edgePoint;
        return [
            card('public', 'edgePointSpent', { edgePoint: name }, playerText),
            card('gm', 'edgePointSpent', { edgePoint: name, kind }, gmTruth),
        ];
    });
}

/**
 * An Edge Point revealed: what it really is, as the player projection gives it to the players it was revealed to. A
 * reveal to everyone is public; a reveal to its holder is whispered to that PC's players (and the GMs, who see
 * every whisper). The GMs need no card of their own.
 */
function edgePointRevealed({ after, entry }: CardContext): ChatCard[] {
    return entry.changes.flatMap((change) => {
        if (change.kind !== 'edgePointRevealed') return [];
        const held = after.edgePoints.find(({ id }) => id === change.edgePoint);
        const pcs = change.to === 'holder' ? [change.pc] : [];
        const seen = held && playerEdgePoint(held, { pcs });
        if (!seen?.truth) return [];
        return [
            {
                ...card(
                    'public',
                    'edgePointRevealed',
                    { edgePoint: seen.name, kind: seen.truth.kind },
                    seen.truth.gmTruth,
                ),
                ...(change.to === 'holder' && { whisperPcs: pcs }),
            },
        ];
    });
}

/**
 * A preparation result. Players are told the degree they are shown and its text (the rules' projection); the GM is
 * told the true degree and its text. A hidden activity has no public card.
 */
function preparationResult({ design, entry }: CardContext): ChatCard[] {
    const { event } = entry;
    if (event.kind !== 'preparationResult') return [];
    const activity = design.preparation.activities.find(({ id }) => id === event.activity);
    if (!activity) return [];
    const shown = shownPreparationResult(design, { activity: event.activity, degree: event.degree });
    const shownDegree = shown?.degree ?? event.degree;
    const gm: ChatCard = {
        ...card(
            'gm',
            'preparationResult',
            { activity: activity.name, degree: event.degree, shown: shownDegree },
            resultFor(activity.results, event.degree)?.gmText ?? '',
        ),
        // The truth is worth a line of its own only when it differs from what the players were told.
        ...(shownDegree !== event.degree && { heading: 'gmFaked' }),
    };
    if (!shown) return [gm];
    return [card('public', 'preparationResult', { activity: shown.name, degree: shown.degree }, shown.playerText), gm];
}

/**
 * Every kind of card, and what posts it, in the order an event's cards are posted: what the GM did comes before what
 * it set off. A complication shown to players joins here in its own task.
 */
const CARD_KINDS = {
    edgePointSpent,
    edgePointRevealed,
    preparationResult,
    bandChanged,
    thresholdCrossed,
    roundEnded,
    timerStarted: timerCards('timerStarted'),
    timerFired: timerCards('timerFired'),
    failed: outcomeCards('failed'),
    succeeded: outcomeCards('succeeded'),
} satisfies Record<string, CardRule>;

type ChatCardKind = keyof typeof CARD_KINDS;

/**
 * The cards one event posts, in the order of `CARD_KINDS`. An undone, orphaned or declined event changed nothing and
 * posts none.
 */
export function chatCardsFor(context: CardContext): ChatCard[] {
    const { entry } = context;
    if (entry.event.undone || entry.missing || entry.declined) return [];
    return Object.values(CARD_KINDS).flatMap((rule) => rule(context));
}

/** Every kind of card, for checking that each is worded. */
export const CHAT_CARD_KINDS = Object.keys(CARD_KINDS) as ChatCardKind[];

/** Cards posted when the GM shows a player card, not by an event. They have a public heading only. */
export const SHOWN_CARD_KINDS = ['complicationShown'] as const;
type ShownCardKind = (typeof SHOWN_CARD_KINDS)[number];

/**
 * A complication's card has just been shown: its name and player text go to the players it was shown to, as the card
 * itself does (spec section 11). Chosen players get it as a whisper, so nobody else learns of it from chat.
 */
export function complicationShownCard(design: Design, id: string, to: 'everyone' | string[]): ChatCard[] {
    const complication = design.complications.find((candidate) => candidate.id === id);
    if (!complication) return [];
    return [
        {
            audience: 'public',
            kind: 'complicationShown',
            data: { complication: complication.name },
            text: complication.playerText,
            ...(to !== 'everyone' && { whisper: to }),
        },
    ];
}
