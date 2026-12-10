import { createImprovisedCheck, removeImprovisedCheck, resolveImprovised } from '../../../foundry/commands';
import { localize } from '../../../foundry/i18n';
import { degreeSchema } from '../../../rules/schema/common';
import { askImprovisedCheck } from '../improvised-form';
import { pickedMember } from '../models/input';
import { type GmViewAction, dataOf } from './data';
import { noteRemoved } from './focus';

/** The right column's improvised checks: made, edited, rolled on and removed at the table. */
export const IMPROVISED_ACTIONS: Record<string, GmViewAction> = {
    async newImprovisedCheck() {
        const design = this.design;
        const runPage = this.runPage;
        if (!design || !runPage) return;
        const fields = await askImprovisedCheck(design);
        if (fields) await createImprovisedCheck(runPage, fields);
    },
    async editImprovisedCheck(_event, target) {
        const existing = this.reading?.state.improvised.find(({ id }) => id === dataOf(target, 'check'));
        const design = this.design;
        const runPage = this.runPage;
        if (!existing || !design || !runPage) return;
        const fields = await askImprovisedCheck(design, existing);
        if (fields) await createImprovisedCheck(runPage, fields);
    },
    /** The PC is optional: a result without one is accepted. */
    async improvisedResult(_event, target) {
        const check = dataOf(target, 'check');
        const runPage = this.runPage;
        if (!runPage) return;
        const pc = pickedMember(this.members, this.pickedPcs, check);
        await resolveImprovised(runPage, { check, degree: degreeSchema.parse(dataOf(target, 'degree')), pc });
    },
    /** Results already rolled stand; only undoing them takes them back, so the dialog says so. */
    async removeImprovisedCheck(_event, target) {
        const runPage = this.runPage;
        if (!runPage) return;
        const yes = await foundry.applications.api.DialogV2.confirm({
            window: { title: localize('GmView.Improvised.RemoveTitle') },
            content: `<p>${localize('GmView.Improvised.RemoveConfirm')}</p>`,
        });
        if (!yes) return;
        const check = dataOf(target, 'check');
        noteRemoved(this, { kind: 'improvised', id: check });
        await removeImprovisedCheck(runPage, check);
    },
};
