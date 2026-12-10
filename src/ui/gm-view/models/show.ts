import type { ShownCard } from '../../../foundry/cards';
import type { CardSubject } from '../../../rules/schema/card';
import type { GmViewInput } from './input';

/** A player the GM can show a card to. */
export interface PlayerUser {
    id: string;
    name: string;
}

/** The value of the "show to" picker that means every player. */
export const EVERYONE = 'everyone';

/** The key of a card in the view's maps. */
export const subjectKey = ({ kind, id }: CardSubject): string => `${kind}:${id ?? ''}`;

/** The Show to players control of one card: whom it is shown to now, and the picker of whom to show it to next. */
export interface ShowControl {
    kind: CardSubject['kind'];
    id?: string;
    key: string;
    shown: boolean;
    everyone: boolean;
    /** The chosen players it is shown to, by name. Empty when shown to everyone or to nobody. */
    names: string;
    targets: { value: string; name: string; selected: boolean }[];
}

const sameCard = (card: ShownCard, subject: CardSubject) =>
    card.subject.kind === subject.kind && card.subject.id === subject.id;

export function showControl({ shown, players, showTargets }: GmViewInput, subject: CardSubject): ShowControl {
    const to = shown.find((card) => sameCard(card, subject))?.to;
    const key = subjectKey(subject);
    const chosen = showTargets.get(key) ?? EVERYONE;
    const nameOf = (id: string) => players.find((player) => player.id === id)?.name ?? id;
    return {
        kind: subject.kind,
        ...(subject.id !== undefined && { id: subject.id }),
        key,
        shown: to !== undefined,
        everyone: to === 'everyone',
        names: Array.isArray(to) ? to.map(nameOf).join(', ') : '',
        targets: [{ id: EVERYONE, name: '' }, ...players].map(({ id, name }) => ({
            value: id,
            name,
            selected: id === chosen,
        })),
    };
}
