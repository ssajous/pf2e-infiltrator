// The template that draws each kind of player card. Adding a kind of card means one entry here, one projection in
// the rules (`rules/player-cards.ts`), and one template. Its page name comes from the rules too (`cardTitle`).
import type { CardKind } from '../../rules/schema/card';
import { templatePath } from '../templates';

export const CARD_KIND_TEMPLATES: Record<CardKind, string> = {
    obstacle: templatePath('cards/obstacle.hbs'),
    complication: templatePath('cards/complication.hbs'),
    opportunity: templatePath('cards/opportunity.hbs'),
    objective: templatePath('cards/objective.hbs'),
    preparation: templatePath('cards/preparation.hbs'),
    howItWorks: templatePath('cards/how-it-works.hbs'),
};
