import { hideCard } from '../../../foundry/cards';
import { showCardToPlayers } from '../../../foundry/show-card';
import { type CardSubject, ELEMENT_CARD_KINDS, type ElementCardKind } from '../../../rules/schema/card';
import { cardPageName } from '../../cards/card-kinds';
import { EVERYONE, subjectKey } from '../models/show';
import { type GmViewAction, dataOf } from './data';

const isElementKind = (kind: string): kind is ElementCardKind =>
    (ELEMENT_CARD_KINDS as readonly string[]).includes(kind);

/** The card a Show or Hide button names with `data-card-kind` and, for an element, `data-card-id`. */
function subjectOf(target: HTMLElement): CardSubject | undefined {
    const kind = dataOf(target, 'cardKind');
    if (isElementKind(kind)) return { kind, id: dataOf(target, 'cardId') };
    if (kind === 'preparation' || kind === 'howItWorks') return { kind };
    return undefined;
}

/** Show to players and Hide, for every kind of card (spec section 9). */
export const CARD_ACTIONS: Record<string, GmViewAction> = {
    async showCard(_event, target) {
        const subject = subjectOf(target);
        const runEntry = this.runEntry;
        const reading = this.reading;
        if (!subject || !runEntry || !reading) return;
        const name = cardPageName(reading.design, reading.state, subject);
        if (name === undefined) return;
        const to = this.showTargets.get(subjectKey(subject)) ?? EVERYONE;
        await showCardToPlayers(runEntry, reading.design, subject, name, to);
    },
    async hideCard(_event, target) {
        const subject = subjectOf(target);
        if (this.runEntry && subject) await hideCard(this.runEntry, subject);
    },
};
