import { localize } from '../../../foundry/i18n';
import { setHasActed, setUndone } from '../../../foundry/run-store';
import {
    complicationDismissedEvent,
    complicationGroupResolvedEvent,
    complicationResolvedEvent,
    complicationTriggeredEvent,
    resultEvent,
    timerDismissedEvent,
    timerEffectsAppliedEvent,
} from '../../../rules/events';
import { degreeSchema } from '../../../rules/schema/common';
import { type GmViewAction, dataOf, flagOf, numberOf, optionalOf, selectedIn } from './data';

const degreeOf = (target: HTMLElement) => {
    const degree = optionalOf(target, 'degree');
    return degree === undefined ? undefined : degreeSchema.parse(degree);
};

/**
 * The PC a complication's result belongs to: the one it falls on (one PC, from the button), or the one picked (every
 * PC). The buttons stay disabled without one; this is the same rule for a click that arrives anyway.
 */
const complicationPc = (target: HTMLElement): string | undefined => optionalOf(target, 'pc');

/** The right column's buttons: "Needs attention", the trigger button, has acted and the log. */
export const ATTENTION_ACTIONS: Record<string, GmViewAction> = {
    /**
     * One PC: names who it falls on, which the rules record by triggering it again by hand. Every PC: picks whose
     * result comes next.
     */
    async setComplicationPc(_event, target) {
        const complication = dataOf(target, 'complication');
        const pc = dataOf(target, 'pc');
        if (dataOf(target, 'rollers') === 'onePc') {
            await this.append((stamp) => complicationTriggeredEvent(stamp, complication, pc));
            return;
        }
        if (this.pickedPcs.get(complication) === pc) this.pickedPcs.delete(complication);
        else this.pickedPcs.set(complication, pc);
        await this.render();
    },
    /** Without a degree it applies the automatic result of a complication that has no check. */
    async resolveComplication(_event, target) {
        const complication = dataOf(target, 'complication');
        const pc = complicationPc(target) ?? this.pickedPcs.get(complication);
        if (flagOf(target, 'needsPc') && pc === undefined) {
            ui.notifications.warn(localize('GmView.PickPcFirst'));
            return;
        }
        const degree = degreeOf(target);
        await this.append((stamp) => complicationResolvedEvent(stamp, { complication, degree, pc }));
    },
    /** A complication with IP is worked on like an obstacle: results earn IP and AP until its IP is met. */
    async complicationResult(_event, target) {
        const complication = dataOf(target, 'complication');
        const degree = degreeSchema.parse(dataOf(target, 'degree'));
        const pc = complicationPc(target);
        await this.append((stamp) => resultEvent(stamp, { target: complication, degree, pc }));
    },
    async resolveGroup(_event, target) {
        const complication = dataOf(target, 'complication');
        const rollers = numberOf(target, 'rollers');
        const successes = Number(selectedIn(target, '.gm-complication'));
        await this.append((stamp) => complicationGroupResolvedEvent(stamp, { complication, successes, rollers }));
    },
    async dismissComplication(_event, target) {
        const complication = dataOf(target, 'complication');
        await this.append((stamp) => complicationDismissedEvent(stamp, complication));
    },
    async triggerComplication(_event, target) {
        const complication = selectedIn(target, '.gm-trigger');
        if (complication) await this.append((stamp) => complicationTriggeredEvent(stamp, complication));
    },
    async applyTimer(_event, target) {
        const timer = dataOf(target, 'timer');
        await this.append((stamp) => timerEffectsAppliedEvent(stamp, timer));
    },
    async dismissTimer(_event, target) {
        const timer = dataOf(target, 'timer');
        await this.append((stamp) => timerDismissedEvent(stamp, timer));
    },
    async toggleHasActed(_event, target) {
        const runPage = this.runPage;
        const run = this.run;
        if (!runPage || !run) return;
        const pc = dataOf(target, 'pc');
        const hasActed = run.hasActed.includes(pc) ? run.hasActed.filter((id) => id !== pc) : [...run.hasActed, pc];
        await setHasActed(runPage, hasActed);
    },
    async setUndone(_event, target) {
        const runPage = this.runPage;
        if (runPage) await setUndone(runPage, dataOf(target, 'event'), flagOf(target, 'undone'));
    },
};
