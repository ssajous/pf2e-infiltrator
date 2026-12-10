// One entry per kind of player card: the template that draws it and the name of its page, which players see in the
// journal's page list. Adding a kind of card means one entry here, one projection in the rules, and one template.
import { localize } from '../../foundry/i18n';
import type { RunState } from '../../rules/reducer/state';
import type { CardKind, CardSubject } from '../../rules/schema/card';
import type { Design } from '../../rules/schema/design';
import { templatePath } from '../templates';

interface CardKindView {
    /** The partial that draws the body of the card. */
    template: string;
    /** The page name: what the card shows, as players may know it. Undefined when the design no longer has it. */
    pageName(design: Design, state: RunState, id: string | undefined): string | undefined;
}

const named =
    (list: (design: Design) => { id: string; name: string }[]) =>
    (design: Design, _state: RunState, id: string | undefined): string | undefined =>
        list(design).find((element) => element.id === id)?.name;

const fixed = (kind: CardKind) => (): string => localize(`Card.Kind.${kind}`);

export const CARD_KIND_VIEWS: Record<CardKind, CardKindView> = {
    obstacle: { template: templatePath('cards/obstacle.hbs'), pageName: named(({ obstacles }) => obstacles) },
    complication: {
        template: templatePath('cards/complication.hbs'),
        pageName: named(({ complications }) => complications),
    },
    opportunity: {
        template: templatePath('cards/opportunity.hbs'),
        pageName: named(({ opportunities }) => opportunities),
    },
    objective: {
        template: templatePath('cards/objective.hbs'),
        // A hidden objective keeps its name off the cards, the page list included.
        pageName: (design, state, id) => {
            const objective = design.objectives.find((candidate) => candidate.id === id);
            if (!objective) return undefined;
            return state.objectives[objective.id].hidden ? localize('Card.Kind.objective') : objective.name;
        },
    },
    preparation: { template: templatePath('cards/preparation.hbs'), pageName: fixed('preparation') },
    howItWorks: { template: templatePath('cards/how-it-works.hbs'), pageName: fixed('howItWorks') },
};

/** The page name of a card. */
export const cardPageName = (design: Design, state: RunState, subject: CardSubject): string | undefined =>
    CARD_KIND_VIEWS[subject.kind].pageName(design, state, subject.id);
