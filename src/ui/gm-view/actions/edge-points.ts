import { grantEdgePoint } from '../../../foundry/commands';
import { saveEdgePointToLibrary } from '../../../foundry/design';
import { localize } from '../../../foundry/i18n';
import {
    complicationResolvedEvent,
    edgePointHolderEvent,
    edgePointRevealEvent,
    edgePointSpendEvent,
    resultEvent,
} from '../../../rules/events';
import { degreeSchema } from '../../../rules/schema/common';
import type { EdgePoint } from '../../../rules/schema/edge-points';
import { libraryEdgePoint } from '../models/edge-points';
import type { GmView } from '../gm-view';
import { askQuickEdgePoint } from '../quick-create';
import { takesResultsLikeObstacle } from '../../../rules/complication-rollers';
import { followUpFor } from './decisions';
import { type GmViewAction, dataOf, flagOf } from './data';

type JournalEntry = foundry.documents.JournalEntry;

/** Gives a held Edge Point to a PC, or back to the party as a whole. One step, from the holder picker. */
export async function setEdgePointHolder(view: GmView, edgePoint: string, holder: string): Promise<void> {
    await view.append((stamp) => edgePointHolderEvent(stamp, edgePoint, holder || undefined));
}

/**
 * Applies the result a spent Edge Point suggests where the GM picked (`kind:id:pc`, from the model): a result on an
 * obstacle or on a complication worked like one, or a complication's resolution, for the PC the model chose.
 */
async function followUp(view: GmView, target: string, degree: string): Promise<void> {
    const takes = (id: string) => {
        const complication = view.design?.complications.find((candidate) => candidate.id === id);
        return complication && takesResultsLikeObstacle(complication);
    };
    const follow = followUpFor(takes, target, degreeSchema.parse(degree));
    if (follow.kind === 'resolution') {
        const { complication, degree: result, pc } = follow;
        await view.append((stamp) => complicationResolvedEvent(stamp, { complication, degree: result, pc }));
        return;
    }
    await view.append((stamp) => resultEvent(stamp, { target: follow.target, degree: follow.degree, pc: follow.pc }));
}

/**
 * Saves an Edge Point to the design's library and says how that went: saved (with the re-import warning), or not
 * saved, in which case the Edge Point is still granted, without a library id.
 */
async function saveToLibraryReported(designEntry: JournalEntry | undefined, edgePoint: EdgePoint) {
    const libraryId = designEntry && (await saveEdgePointToLibrary(designEntry, edgePoint).catch(reportError));
    if (libraryId) ui.notifications.info(localize('GmView.EdgePoints.SavedToLibrary'));
    else ui.notifications.warn(localize('GmView.EdgePoints.SaveFailed'));
    return libraryId;
}

function reportError(error: unknown): undefined {
    console.error(error);
    return undefined;
}

/** The Edge Point buttons in the right column, quick create and the library. */
export const EDGE_POINT_ACTIONS: Record<string, GmViewAction> = {
    /** Spending marks it used; the chat card follows from the store. The result is the GM's next press. */
    async spendEdgePoint(_event, target) {
        const edgePoint = dataOf(target, 'edgePoint');
        await this.append((stamp) => edgePointSpendEvent(stamp, edgePoint));
    },
    async revealEdgePoint(_event, target) {
        const edgePoint = dataOf(target, 'edgePoint');
        const to = dataOf(target, 'to') === 'holder' ? 'holder' : 'everyone';
        await this.append((stamp) => edgePointRevealEvent(stamp, edgePoint, to));
    },
    async followUpEdgePoint(_event, target) {
        const edgePoint = dataOf(target, 'edgePoint');
        // What the model drew as picked: a pick that no longer fits (the holder changed, the target closed) is not it.
        const where = dataOf(target, 'target');
        if (!where) return;
        this.followedUp.add(edgePoint);
        await followUp(this, where, dataOf(target, 'degree'));
    },
    async grantFromLibrary(_event, target) {
        const id = dataOf(target, 'library');
        const design = this.design;
        const edgePoint = design && libraryEdgePoint({ design }, id);
        if (!edgePoint) return;
        const runPage = this.runPage;
        if (runPage) await grantEdgePoint(runPage, edgePoint, id, this.libraryHolders.get(id) || undefined);
    },
    /** New Good EP and New Poisoned EP: a name and Enter is enough (spec section 10). */
    async newEdgePoint(_event, target) {
        const created = await askQuickEdgePoint(this.members, flagOf(target, 'poisoned'));
        if (!created) return;
        const libraryId = created.save ? await saveToLibraryReported(this.designEntry, created.edgePoint) : undefined;
        const runPage = this.runPage;
        if (runPage) await grantEdgePoint(runPage, created.edgePoint, libraryId, created.holder);
    },
};
