import { localize } from '../../../foundry/i18n';
import { addAp, addApForReason, endRound, jumpToBand } from '../../../foundry/commands';
import { clockPauseEvent } from '../../../rules/events';
import { apPoolSchema } from '../../../rules/schema/effects';
import { type GmViewAction, dataOf, flagOf, numberOf } from './data';

/** The top strip's buttons. */
export const STRIP_ACTIONS: Record<string, GmViewAction> = {
    async endRound() {
        const runPage = this.runPage;
        if (runPage) await endRound(runPage);
    },
    async togglePause(_event, target) {
        const paused = !flagOf(target, 'paused');
        await this.append((stamp) => clockPauseEvent(stamp, paused));
    },
    async adjustAp(_event, target) {
        const pool = apPoolSchema.parse(dataOf(target, 'pool'));
        const runPage = this.runPage;
        if (runPage) await addAp(runPage, pool, numberOf(target, 'amount'));
    },
    /** With one jump per encounter, a second jump asks first rather than being refused (spec section 8). */
    async jump(_event, target) {
        const band = dataOf(target, 'band');
        if (flagOf(target, 'confirm')) {
            const yes = await foundry.applications.api.DialogV2.confirm({
                window: { title: localize('GmView.Jump.ConfirmTitle') },
                content: `<p>${localize('GmView.Jump.Confirm')}</p>`,
            });
            if (!yes) return;
        }
        const runPage = this.runPage;
        if (runPage) await jumpToBand(runPage, band);
    },
    /** The right column's jump bar brings a section into view; nothing is collapsed. */
    async scrollToSection(_event, target) {
        const section = this.element.querySelector(`.gm-right .${dataOf(target, 'section')}`);
        section?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    },
    async apReason(_event, target) {
        const runPage = this.runPage;
        if (runPage) await addApForReason(runPage, dataOf(target, 'reason'));
    },
};
