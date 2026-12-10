import { describe, expect, it } from 'vitest';
import { attentionModel } from '../../../src/ui/gm-view/models/attention';
import { objectivesModel } from '../../../src/ui/gm-view/models/objectives';
import { opportunitiesModel } from '../../../src/ui/gm-view/models/opportunities';
import { preparationModel } from '../../../src/ui/gm-view/models/preparation';
import { showControl, shownCardsModel } from '../../../src/ui/gm-view/models/show';
import { adjustAp, start } from '../../rules/reducer/helpers';
import { inputOf, run } from './helpers';

describe('showControl', () => {
    const state = run(start('quiet-night'));

    it('offers every player and everyone, everyone picked until the GM picks', () => {
        const control = showControl(inputOf(state), { kind: 'complication', id: 'curious-porter' });
        expect(control).toMatchObject({ key: 'complication:curious-porter', shown: false, everyone: false, names: '' });
        expect(control.targets.map(({ value, selected }) => [value, selected])).toEqual([
            ['everyone', true],
            ['user1', false],
            ['user2', false],
        ]);
        const picked = showControl(
            inputOf(state, { showTargets: new Map([['complication:curious-porter', 'user2']]) }),
            {
                kind: 'complication',
                id: 'curious-porter',
            },
        );
        expect(picked.targets.find(({ selected }) => selected)?.value).toBe('user2');
    });

    it('says whom a card is shown to: everyone, or the chosen players by name', () => {
        const toEveryone = inputOf(state, { shown: [{ subject: { kind: 'preparation' }, to: 'everyone' }] });
        expect(showControl(toEveryone, { kind: 'preparation' })).toMatchObject({ shown: true, everyone: true });
        const toOne = inputOf(state, { shown: [{ subject: { kind: 'preparation' }, to: ['user1'] }] });
        expect(showControl(toOne, { kind: 'preparation' })).toMatchObject({
            shown: true,
            everyone: false,
            names: 'Player One',
        });
        expect(showControl(toOne, { kind: 'howItWorks' }).shown).toBe(false);
    });

    it('is on every kind of element the GM view lists, and on the two cards of the run', () => {
        const input = inputOf(run(start('quiet-night'), adjustAp('visible', 4)));
        const [inside, ledger] = objectivesModel(input);
        expect(inside.show?.key).toBe('objective:get-inside');
        expect(ledger.show).toBeUndefined();
        expect(inside.obstacles[0].show.key).toBe('obstacle:wharf-door');
        expect(opportunitiesModel(input)[0].show.key).toBe('opportunity:listen-at-the-stair');
        const porter = attentionModel(input).find((row) => row.kind === 'complication');
        expect(porter?.kind === 'complication' && porter.show.key).toBe('complication:curious-porter');
        const { cards } = preparationModel(input);
        expect([cards.preparation.key, cards.howItWorks.key]).toEqual(['preparation:', 'howItWorks:']);
    });
});

describe('shownCardsModel', () => {
    it('lists every shown card by name and whom it is shown to, whatever its element is doing', () => {
        const input = inputOf(run(start('quiet-night')), {
            shown: [
                { subject: { kind: 'complication', id: 'curious-porter' }, to: ['user2'] },
                { subject: { kind: 'howItWorks' }, to: 'everyone' },
            ],
        });
        expect(shownCardsModel(input)).toEqual([
            {
                kind: 'complication',
                id: 'curious-porter',
                name: 'A Curious Porter',
                everyone: false,
                names: 'Player Two',
            },
            { kind: 'howItWorks', everyone: true, names: '' },
        ]);
    });
});
