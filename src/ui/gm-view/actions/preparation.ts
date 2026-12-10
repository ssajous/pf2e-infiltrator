import { beginInfiltration } from '../../../foundry/commands';
import { extraDayEvent, preparationResultEvent } from '../../../rules/events';
import { degreeSchema } from '../../../rules/schema/common';
import { CANCELLED, chooseStartOption } from '../../start-option-dialog';
import { pickedMember } from '../models/input';
import { type GmViewAction, dataOf } from './data';

/** The Preparation tab's buttons. */
export const PREPARATION_ACTIONS: Record<string, GmViewAction> = {
    /** A result on an activity, for the PC picked on it. Without one there is nothing to append (see `needsPc`). */
    async preparationResult(_event, target) {
        const activity = dataOf(target, 'activity');
        const degree = degreeSchema.parse(dataOf(target, 'degree'));
        const pc = pickedMember(this.members, this.pickedPcs, activity);
        if (pc === undefined) return;
        this.pickedPcs.delete(activity);
        await this.append((stamp) => preparationResultEvent(stamp, { activity, degree, pc }));
    },
    async takeExtraDay(_event, target) {
        const extraDay = dataOf(target, 'extraDay');
        await this.append((stamp) => extraDayEvent(stamp, extraDay));
    },
    /**
     * "Prep done" (spec section 10): asks for the start option, which preparation may have changed, and starts the
     * infiltration, which locks preparation. The window turns to the run tab.
     */
    async lockPreparation() {
        const design = this.design;
        if (!design) return;
        const startOption = await chooseStartOption(design);
        if (startOption === CANCELLED) return;
        const runPage = this.runPage;
        if (runPage) await beginInfiltration(runPage, startOption);
        this.changeTab('run', 'primary');
    },
};
