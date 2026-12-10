import { localize } from '../../../foundry/i18n';
import { adjustApEvent, apReasonEvent, clockPauseEvent, endRoundEvent, jumpEvent } from '../../../rules/events';
import { apPoolSchema } from '../../../rules/schema/effects';
import { type GmViewAction, dataOf, flagOf, numberOf } from './data';

/** The top strip's buttons. */
export const STRIP_ACTIONS: Record<string, GmViewAction> = {
    /** End round also clears who has acted, in the same update. */
    async endRound() {
        await this.append(endRoundEvent, { hasActed: [] });
    },
    async togglePause(_event, target) {
        const paused = !flagOf(target, 'paused');
        await this.append((stamp) => clockPauseEvent(stamp, paused));
    },
    async adjustAp(_event, target) {
        const pool = apPoolSchema.parse(dataOf(target, 'pool'));
        const amount = numberOf(target, 'amount');
        await this.append((stamp) => adjustApEvent(stamp, pool, amount));
    },
    /**
     * The jump names the band its button showed, so it lands there whatever is undone before it. With one jump per
     * encounter, a second jump asks first rather than being refused (spec section 8).
     */
    async jump(_event, target) {
        const band = dataOf(target, 'band');
        if (flagOf(target, 'confirm')) {
            const yes = await foundry.applications.api.DialogV2.confirm({
                window: { title: localize('GmView.Jump.ConfirmTitle') },
                content: `<p>${localize('GmView.Jump.Confirm')}</p>`,
            });
            if (!yes) return;
        }
        await this.append((stamp) => jumpEvent(stamp, band));
    },
    async apReason(_event, target) {
        const reason = dataOf(target, 'reason');
        await this.append((stamp) => apReasonEvent(stamp, reason));
    },
};
