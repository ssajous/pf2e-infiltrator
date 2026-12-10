import { localize } from '../../../foundry/i18n';
import { applyTimer, dismissComplication, dismissTimer, resolveGroup, startTimer } from '../../../foundry/commands';
import { setHasActed, setUndone } from '../../../foundry/run-store';
import {
    complicationPcEvent,
    complicationResolvedEvent,
    complicationTriggeredEvent,
    resultEvent,
} from '../../../rules/events';
import { degreeSchema } from '../../../rules/schema/common';
import { chosenTrigger } from '../models/input';
import { clampedSuccesses } from './decisions';
import { firedTimerSeen, liveTimerSeen, waitingComplicationSeen } from './seen';
import { type GmViewAction, dataOf, flagOf, numberOf, optionalOf, toggleIn } from './data';
import { noteResolved } from './focus';

const degreeOf = (target: HTMLElement) => {
    const degree = optionalOf(target, 'degree');
    return degree === undefined ? undefined : degreeSchema.parse(degree);
};

/**
 * The PC a complication's result belongs to, as the model worked it out for the button: the one it falls on (one PC)
 * or the one picked who is still in the party and has not faced it (every PC).
 */
const complicationPc = (target: HTMLElement): string | undefined => optionalOf(target, 'pc');

/** A control that cannot say what it was drawn with is out of date: the GM is told, and the view is drawn again. */
function staleControl(view: { render(): unknown }): void {
    ui.notifications.warn(localize('GmView.StaleControl'));
    void view.render();
}

/** The right column's buttons, also in the focus panes: "Needs attention", the trigger button, has acted and the log. */
export const ATTENTION_ACTIONS: Record<string, GmViewAction> = {
    /**
     * One PC: names who it falls on. Every PC: picks whose result comes next.
     */
    async setComplicationPc(_event, target) {
        const complication = dataOf(target, 'complication');
        const pc = dataOf(target, 'pc');
        if (dataOf(target, 'rollers') === 'onePc') {
            await this.append((stamp) => complicationPcEvent(stamp, complication, pc));
            return;
        }
        await toggleIn(this, this.pickedPcs, complication, pc, 'right');
    },
    /** Without a degree it applies the automatic result of a complication that has no check. */
    async resolveComplication(_event, target) {
        const complication = dataOf(target, 'complication');
        const pc = complicationPc(target);
        if (flagOf(target, 'needsPc') && pc === undefined) {
            ui.notifications.warn(localize(`GmView.PickPc.${dataOf(target, 'rollers')}`));
            return;
        }
        const degree = degreeOf(target);
        // A PC faces an every-PC complication once: the next result belongs to someone else.
        this.pickedPcs.delete(complication);
        noteResolved(this, { kind: 'complication', id: complication });
        await this.append((stamp) => complicationResolvedEvent(stamp, { complication, degree, pc }));
    },
    /** A complication with IP is worked on like an obstacle: results earn IP and AP until its IP is met. */
    async complicationResult(_event, target) {
        const complication = dataOf(target, 'complication');
        const degree = degreeSchema.parse(dataOf(target, 'degree'));
        const pc = complicationPc(target);
        noteResolved(this, { kind: 'complication', id: complication });
        await this.append((stamp) => resultEvent(stamp, { target: complication, degree, pc }));
    },
    async resolveGroup(_event, target) {
        const complication = dataOf(target, 'complication');
        const rollers = numberOf(target, 'rollers');
        // With nobody to roll there is nothing to score; the rules refuse a group of none.
        if (rollers < 1) return;
        const successes = clampedSuccesses(this.groupSuccesses.get(complication), rollers);
        this.groupSuccesses.delete(complication);
        noteResolved(this, { kind: 'complication', id: complication });
        const runPage = this.runPage;
        if (runPage) await resolveGroup(runPage, complication, successes, rollers);
    },
    async dismissComplication(_event, target) {
        const complication = dataOf(target, 'complication');
        const seen = waitingComplicationSeen(target.dataset);
        const runPage = this.runPage;
        if (!seen) return staleControl(this);
        noteResolved(this, { kind: 'complication', id: complication });
        if (runPage) await dismissComplication(runPage, complication, seen);
    },
    /** The complication its pane names, or the one picked beside Full view's button. */
    async triggerComplication(_event, target) {
        const complication =
            optionalOf(target, 'complication') ?? chosenTrigger(this.design?.complications ?? [], this.triggerChoice);
        if (complication) await this.append((stamp) => complicationTriggeredEvent(stamp, complication));
    },
    async startTimer() {
        const timers = (this.design?.timers ?? []).filter(
            ({ id }) => this.reading?.state.timers[id]?.status === 'idle',
        );
        const timer = chosenTrigger(timers, this.timerChoice);
        const runPage = this.runPage;
        if (timer && runPage) await startTimer(runPage, timer);
    },
    async applyTimer(_event, target) {
        const timer = dataOf(target, 'timer');
        const seen = firedTimerSeen(target.dataset);
        const runPage = this.runPage;
        if (!seen) return staleControl(this);
        noteResolved(this, { kind: 'timer', id: timer });
        if (runPage) await applyTimer(runPage, timer, seen);
    },
    async dismissTimer(_event, target) {
        const timer = dataOf(target, 'timer');
        const seen = liveTimerSeen(target.dataset);
        const runPage = this.runPage;
        if (!seen) return staleControl(this);
        noteResolved(this, { kind: 'timer', id: timer });
        if (runPage) await dismissTimer(runPage, timer, seen);
    },
    async toggleHasActed(_event, target) {
        const runPage = this.runPage;
        if (runPage) await setHasActed(runPage, dataOf(target, 'pc'), !flagOf(target, 'acted'));
    },
    /** Undo on an orphaned event's own pane resolves that Needs you item. */
    async setUndone(_event, target) {
        const event = dataOf(target, 'event');
        noteResolved(this, { kind: 'orphan', id: event });
        const runPage = this.runPage;
        if (runPage) await setUndone(runPage, event, flagOf(target, 'undone'));
    },
};
