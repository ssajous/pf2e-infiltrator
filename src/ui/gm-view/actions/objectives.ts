import { hideCard, showCard } from '../../../foundry/cards';
import { localize } from '../../../foundry/i18n';
import {
    adjustIpEvent,
    adjustProgressEvent,
    applyOptionEffectEvent,
    flagChangeEvent,
    markObjectiveCompleteEvent,
    markObstacleOvercomeEvent,
    markPcDoneEvent,
    objectiveHiddenEvent,
    opportunityResultEvent,
    resultEvent,
} from '../../../rules/events';
import type { CardSubject } from '../../../rules/schema/card';
import { degreeSchema } from '../../../rules/schema/common';
import type { GmView } from '../gm-view';
import { namedOptionOf, pickedMember } from '../models/input';
import { type GmViewAction, dataOf, flagOf, numberOf, optionalOf, toggleIn } from './data';

const obstacleCard = (id: string): CardSubject => ({ kind: 'obstacle', id });

/**
 * The PC an individual obstacle's result or IP belongs to. The buttons stay disabled until one is picked; this is
 * the same rule for a click that arrives anyway. The scope comes from the design, without replaying the run.
 */
function pcFor(view: GmView, obstacle: string): { ok: boolean; pc?: string } {
    const individual = view.design?.obstacles.find(({ id }) => id === obstacle)?.scope === 'individual';
    if (!individual) return { ok: true };
    const pc = pickedMember(view.members, view.pickedPcs, obstacle);
    if (pc === undefined) ui.notifications.warn(localize('GmView.PickPcFirst'));
    return { ok: pc !== undefined, pc };
}

/** The left column's buttons: objectives, obstacles, flags and opportunities. */
export const OBJECTIVE_ACTIONS: Record<string, GmViewAction> = {
    async setObjectiveHidden(_event, target) {
        const objective = dataOf(target, 'objective');
        const hidden = flagOf(target, 'hidden');
        await this.append((stamp) => objectiveHiddenEvent(stamp, objective, hidden));
    },
    async adjustProgress(_event, target) {
        const objective = dataOf(target, 'objective');
        const amount = numberOf(target, 'amount');
        await this.append((stamp) => adjustProgressEvent(stamp, objective, amount));
    },
    async markObjectiveComplete(_event, target) {
        const objective = dataOf(target, 'objective');
        const marked = flagOf(target, 'marked');
        await this.append((stamp) => markObjectiveCompleteEvent(stamp, objective, marked));
    },
    async markPcDone(_event, target) {
        const mark = {
            objective: dataOf(target, 'objective'),
            pc: dataOf(target, 'pc'),
            marked: flagOf(target, 'marked'),
        };
        await this.append((stamp) => markPcDoneEvent(stamp, mark));
    },
    async pickPc(_event, target) {
        const part = dataOf(target, 'part') === 'preparation' ? 'preparation' : 'left';
        await toggleIn(this, this.pickedPcs, dataOf(target, 'element'), dataOf(target, 'pc'), part);
    },
    /** Names an option for the next result on the obstacle (spec section 8, "Naming the option"). */
    async nameOption(_event, target) {
        await toggleIn(this, this.namedOptions, dataOf(target, 'obstacle'), dataOf(target, 'option'), 'left');
    },
    async result(_event, target) {
        const obstacle = dataOf(target, 'obstacle');
        const { ok, pc } = pcFor(this, obstacle);
        if (!ok) return;
        const degree = degreeSchema.parse(dataOf(target, 'degree'));
        const options = this.design?.obstacles.find(({ id }) => id === obstacle)?.options ?? [];
        const option = namedOptionOf(options, this.namedOptions, obstacle);
        this.namedOptions.delete(obstacle);
        await this.append((stamp) => resultEvent(stamp, { target: obstacle, degree, option, pc }));
    },
    async adjustIp(_event, target) {
        const obstacle = dataOf(target, 'obstacle');
        const { ok, pc } = pcFor(this, obstacle);
        if (!ok) return;
        const amount = numberOf(target, 'amount');
        await this.append((stamp) => adjustIpEvent(stamp, { obstacle, amount, pc }));
    },
    async applyOptionEffect(_event, target) {
        const obstacle = dataOf(target, 'obstacle');
        const option = dataOf(target, 'option');
        await this.append((stamp) => applyOptionEffectEvent(stamp, obstacle, option));
    },
    async markObstacleOvercome(_event, target) {
        const obstacle = dataOf(target, 'obstacle');
        const marked = flagOf(target, 'marked');
        await this.append((stamp) => markObstacleOvercomeEvent(stamp, obstacle, marked));
    },
    async setFlag(_event, target) {
        const flag = dataOf(target, 'flag');
        const value = flagOf(target, 'value');
        await this.append((stamp) => flagChangeEvent(stamp, flag, value));
    },
    async showCard(_event, target) {
        const obstacle = this.design?.obstacles.find(({ id }) => id === dataOf(target, 'obstacle'));
        if (this.runEntry && obstacle) await showCard(this.runEntry, obstacleCard(obstacle.id), obstacle.name);
    },
    async hideCard(_event, target) {
        if (this.runEntry) await hideCard(this.runEntry, obstacleCard(dataOf(target, 'obstacle')));
    },
    /** Without a degree it applies the automatic result of an opportunity that has no check. */
    async opportunityResult(_event, target) {
        const opportunity = dataOf(target, 'opportunity');
        const degree = optionalOf(target, 'degree');
        const result = { opportunity, degree: degree === undefined ? undefined : degreeSchema.parse(degree) };
        await this.append((stamp) => opportunityResultEvent(stamp, result));
    },
};
