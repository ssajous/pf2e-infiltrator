import { describe, expect, it } from 'vitest';
import { objectiveHiddenEvent } from '../../../src/rules/events';
import { flagsModel, objectivesModel } from '../../../src/ui/gm-view/models/objectives';
import {
    adjustIp,
    complicationTriggered,
    flagChange,
    markObstacleOvercome,
    markPcDone,
    result,
    type Step,
    start,
} from '../../rules/reducer/helpers';
import { inputOf, run } from './helpers';

const objectiveHidden =
    (objective: string, hidden: boolean): Step =>
    (stamp) =>
        objectiveHiddenEvent(stamp, objective, hidden);

const fresh = run(start('quiet-night'));
const obstacle = (state: ReturnType<typeof run>, id: string, extra = {}) =>
    objectivesModel(inputOf(state, extra))
        .flatMap(({ obstacles }) => obstacles)
        .find((row) => row.id === id);

describe('objectivesModel', () => {
    it('lists the objectives in order, with progress in the unit of their completion kind', () => {
        const rows = objectivesModel(
            inputOf(run(start('quiet-night'), result('wharf-door', 'success', { pc: 'pc1' }))),
        );
        expect(
            rows.map(({ id, completion, progress, target, hidden }) => ({ id, completion, progress, target, hidden })),
        ).toEqual([
            { id: 'get-inside', completion: 'eachPcAnyOne', progress: 1, target: 4, hidden: false },
            { id: 'reach-the-ledger', completion: 'ipTarget', progress: 0, target: 5, hidden: false },
        ]);
    });

    it('shows the hidden state the run gives an objective', () => {
        const [inside] = objectivesModel(inputOf(run(start('quiet-night'), objectiveHidden('get-inside', true))));
        expect(inside.hidden).toBe(true);
    });

    it('lets the GM mark each PC done on an eachPcAnyOne objective', () => {
        const [inside, ledger] = objectivesModel(
            inputOf(run(start('quiet-night'), markPcDone({ objective: 'get-inside', pc: 'pc3' }))),
        );
        expect(inside.pcs.map(({ id, done }) => [id, done])).toEqual([
            ['pc1', false],
            ['pc2', false],
            ['pc3', true],
            ['pc4', false],
        ]);
        expect(ledger.pcs).toEqual([]);
    });

    it('tells a PC marked done from one done through play, which only a mark can undo', () => {
        const [inside] = objectivesModel(
            inputOf(
                run(
                    start('quiet-night'),
                    result('wharf-door', 'success', { pc: 'pc1' }),
                    markPcDone({ objective: 'get-inside', pc: 'pc3' }),
                ),
            ),
        );
        expect(inside.pcs.map(({ id, done, marked }) => [id, done, marked])).toEqual([
            ['pc1', true, false],
            ['pc2', false, false],
            ['pc3', true, true],
            ['pc4', false, false],
        ]);
    });

    it('says why an obstacle is locked: its requirement text, or the obstacle it waits for', () => {
        expect(obstacle(fresh, 'counting-floor')).toMatchObject({
            status: 'locked',
            lock: { by: 'requirements', text: "The party knows tonight's password." },
        });
        expect(obstacle(fresh, 'night-clerks')?.lock).toBeUndefined();
    });

    it('puts a toggle for each flag an obstacle reads beside it', () => {
        expect(obstacle(fresh, 'counting-floor')?.gates).toEqual([
            { id: 'password-known', label: "The party knows tonight's password", value: false },
        ]);
        expect(obstacle(fresh, 'cellar-grate')?.gates.map(({ id }) => id)).toEqual(['grate-blown']);
        expect(
            obstacle(run(start('quiet-night'), flagChange('grate-blown', true)), 'cellar-grate')?.gates[0].value,
        ).toBe(true);
    });

    it('lists every option with its resolved DC, whether it is closed, and whether it has a twist', () => {
        const options = obstacle(fresh, 'strongroom-door')?.options;
        expect(options?.map(({ id, dc, closed, twist }) => ({ id, dc, closed, twist }))).toEqual([
            { id: 'pick-the-lock', dc: 22, closed: false, twist: true },
            { id: 'read-the-maker', dc: 22, closed: false, twist: false },
            { id: 'force-the-hinges', dc: 20, closed: false, twist: true },
        ]);
    });

    it('carries the GM text, twists and payoff', () => {
        expect(obstacle(fresh, 'strongroom-door')).toMatchObject({
            gmText: expect.stringContaining('three-tumbler'),
            twists: expect.stringContaining('hinges'),
            payoff: expect.stringContaining('ledger'),
        });
    });

    it('shows the group pool, and per PC IP on an individual obstacle once a PC is picked', () => {
        expect(obstacle(run(start('quiet-night'), result('night-clerks', 'success')), 'night-clerks')).toMatchObject({
            ip: 1,
            need: 2,
            individual: false,
            needsPc: false,
            pcs: [],
        });
        const state = run(start('quiet-night'), adjustIp({ obstacle: 'wharf-door', amount: 1, pc: 'pc2' }));
        const unpicked = obstacle(state, 'wharf-door');
        expect(unpicked).toMatchObject({ individual: true, needsPc: true });
        expect(unpicked?.ip).toBeUndefined();
        const picked = obstacle(state, 'wharf-door', { pickedPcs: new Map([['wharf-door', 'pc1']]) });
        expect(picked?.needsPc).toBe(false);
        expect(picked?.pcs.map(({ id, picked: isPicked, ip, done }) => [id, isPicked, ip, done])).toEqual([
            ['pc1', true, 0, false],
            ['pc2', false, 1, true],
            ['pc3', false, 0, false],
            ['pc4', false, 0, false],
        ]);
    });

    it('does not count a PC who left the party as picked', () => {
        expect(obstacle(fresh, 'wharf-door', { pickedPcs: new Map([['wharf-door', 'gone']]) })?.needsPc).toBe(true);
    });

    it('marks the PCs a waiting complication blocks', () => {
        const state = run(start('quiet-night'), complicationTriggered('curious-porter', 'pc2'));
        expect(
            obstacle(state, 'wharf-door')
                ?.pcs.filter(({ blocked }) => blocked)
                .map(({ id }) => id),
        ).toEqual(['pc2']);
    });

    it('keeps the option the GM named, and lists the options whose effects may be owed', () => {
        expect(
            obstacle(fresh, 'strongroom-door', { namedOptions: new Map([['strongroom-door', 'force-the-hinges']]) })
                ?.namedOption,
        ).toBe('force-the-hinges');
        expect(
            obstacle(fresh, 'strongroom-door', { namedOptions: new Map([['strongroom-door', 'gone']]) })?.namedOption,
        ).toBeUndefined();
        const owed = run(start('quiet-night'), result('strongroom-door', 'success'));
        expect(obstacle(owed, 'strongroom-door')?.pending).toEqual([
            {
                id: 'force-the-hinges',
                approach: 'Force the hinges.',
                effects: [{ kind: 'ap', details: { amount: 1, pool: 'visible' } }],
            },
        ]);
    });

    it('tells a mark the GM can clear from an obstacle overcome through play', () => {
        const played = run(start('quiet-night'), result('night-clerks', 'criticalSuccess'));
        expect(obstacle(played, 'night-clerks')).toMatchObject({ status: 'overcome', marked: false });
        expect(obstacle(run(start('quiet-night'), markObstacleOvercome('night-clerks')), 'night-clerks')).toMatchObject(
            {
                status: 'overcome',
                marked: true,
            },
        );
    });

    it('marks the obstacles whose card players can see', () => {
        const shown = [{ subject: { kind: 'obstacle' as const, id: 'wharf-door' }, to: 'everyone' as const }];
        expect(obstacle(fresh, 'wharf-door', { shown })?.show.shown).toBe(true);
        expect(obstacle(fresh, 'roof-skylight', { shown })?.show.shown).toBe(false);
    });
});

describe('flagsModel', () => {
    it('lists every flag once, with its value', () => {
        expect(flagsModel(inputOf(run(start('house-on-edge')))).map(({ id, value }) => [id, value])).toEqual([
            ['house-warned', true],
            ['password-known', false],
            ['grate-blown', false],
        ]);
    });
});
