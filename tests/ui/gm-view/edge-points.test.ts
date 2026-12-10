import { describe, expect, it } from 'vitest';
import { edgePointsModel, libraryEdgePoint, libraryModel } from '../../../src/ui/gm-view/models/edge-points';
import { quickCreated } from '../../../src/ui/gm-view/models/quick-create';
import {
    adjustAp,
    complicationPc,
    edgePointGrant,
    edgePointHolder,
    edgePointReveal,
    edgePointSpend,
    start,
} from '../../rules/reducer/helpers';
import { example, inputOf, run } from './helpers';

const grant = (id: string, holder?: string) => edgePointGrant(libraryEdgePoint({ design: example }, id)!, id, holder);

describe('edgePointsModel', () => {
    it('shows each held Edge Point with what players see and its truth', () => {
        const [manifest] = edgePointsModel(inputOf(run(start('quiet-night'), grant('forged-manifest', 'pc2'))));
        expect(manifest).toMatchObject({
            name: 'A Forged Manifest',
            playerText: 'Paperwork for a delivery that never existed.',
            restriction: 'Only where someone checks papers.',
            kind: 'good',
            poisoned: false,
            gmTruth: 'Good work. It holds up wherever papers are checked.',
            holderName: 'PC 2',
            spent: false,
        });
        expect(manifest.holders.filter(({ picked }) => picked).map(({ id }) => id)).toEqual(['pc2']);
    });

    it('says where a restricted Edge Point is meant to be used: open obstacles and waiting complications', () => {
        const [manifest] = edgePointsModel(
            inputOf(run(start('quiet-night'), adjustAp('visible', 4), grant('forged-manifest'))),
        );
        expect(manifest.usableOn).toEqual(['A Curious Porter', 'The Wharf Door', 'The Night Clerks']);
        const [pass] = edgePointsModel(inputOf(run(start('quiet-night'), grant('dock-pass'))));
        expect(pass.usableOn).toEqual([]);
    });

    it('offers the follow-up a spent Edge Point suggests, and none for a dud', () => {
        const state = run(
            start('quiet-night'),
            grant('false-floor-plan', 'pc2'),
            edgePointSpend('e2'),
            grant('worthless-pass'),
            edgePointSpend('e4'),
        );
        const [cursed, dud] = edgePointsModel(inputOf(state));
        expect(cursed).toMatchObject({
            kind: 'cursed',
            poisoned: true,
            spent: true,
            followUp: { degree: 'criticalFailure' },
        });
        expect(cursed.followUp?.targets[0]).toEqual({
            kind: 'obstacle',
            id: 'wharf-door',
            name: 'The Wharf Door',
            pc: 'pc2',
            key: 'obstacle:wharf-door:pc2',
            selected: false,
        });
        // Among several targets nothing is picked until the GM picks, so no default can move.
        expect(cursed.followUp?.selectedKey).toBeUndefined();
        const picked = edgePointsModel(
            inputOf(state, { followUpTargets: new Map([['e2', 'obstacle:roof-skylight:pc2']]) }),
        )[0].followUp;
        expect(picked?.selectedKey).toBe('obstacle:roof-skylight:pc2');
        // A pick made for the old holder no longer fits, so nothing is picked and nothing can be sent.
        const stale = edgePointsModel(
            inputOf(state, { followUpTargets: new Map([['e2', 'obstacle:roof-skylight:pc1']]) }),
        )[0].followUp;
        expect(stale?.selectedKey).toBeUndefined();
        expect(stale?.targets.some(({ selected }) => selected)).toBe(false);
        expect(edgePointsModel(inputOf(state, { followedUp: new Set(['e2']) }))[0].followUp).toBeUndefined();
        expect(dud).toMatchObject({ kind: 'dud', spent: true });
        expect(dud.followUp).toBeUndefined();
    });

    it('offers a follow-up only on obstacles the party can work on now', () => {
        const state = run(start('quiet-night'), grant('dock-pass', 'pc1'), edgePointSpend('e2'));
        const offered = edgePointsModel(inputOf(state))[0].followUp?.targets.map(({ id }) => id) ?? [];
        const workable = example.obstacles
            .filter(({ id }) => state.obstacles[id].status === 'open')
            .map(({ id }) => id);
        expect(offered).toEqual(workable);
        expect(offered).not.toContain('counting-floor');
    });

    it('picks a lone follow-up target by itself', () => {
        const manifest = edgePointGrant(
            {
                ...libraryEdgePoint({ design: example }, 'forged-manifest')!,
                restriction: { text: 'Only the clerks', targets: ['night-clerks'] },
            },
            'forged-manifest',
            'pc1',
        );
        const state = run(start('quiet-night'), manifest, edgePointSpend('e2'));
        expect(edgePointsModel(inputOf(state))[0].followUp?.selectedKey).toBe('obstacle:night-clerks:pc1');
    });

    it('offers a follow-up only where it can name the PC: the holder, or whom a complication falls on', () => {
        const state = run(
            start('quiet-night'),
            adjustAp('visible', 4),
            complicationPc('curious-porter', 'pc3'),
            grant('dock-pass'),
            edgePointSpend('e4'),
        );
        const targets = edgePointsModel(inputOf(state))[0].followUp?.targets ?? [];
        expect(targets[0]).toMatchObject({ kind: 'complication', id: 'curious-porter', pc: 'pc3' });
        const individual = new Set(example.obstacles.filter(({ scope }) => scope === 'individual').map(({ id }) => id));
        expect(targets.filter(({ id }) => individual.has(id))).toEqual([]);
        expect(targets.some(({ kind }) => kind === 'obstacle')).toBe(true);
    });

    it('shows a leaky Edge Point cost, a reveal and a new holder', () => {
        const state = run(
            start('quiet-night'),
            grant('chatty-contact'),
            edgePointHolder('e2', 'pc3'),
            edgePointReveal('e2', 'holder'),
        );
        expect(edgePointsModel(inputOf(state))[0]).toMatchObject({
            leaks: { amount: 1, when: 'spent' },
            holderName: 'PC 3',
            revealedTo: { pcs: 'PC 3' },
        });
    });
});

describe('libraryModel', () => {
    it('lists the library to grant from, and a grant copies an entry without its id', () => {
        expect(libraryModel(inputOf(run())).map(({ id, kind }) => [id, kind])).toEqual([
            ['dock-pass', 'good'],
            ['forged-manifest', 'good'],
            ['worthless-pass', 'dud'],
            ['false-floor-plan', 'cursed'],
            ['chatty-contact', 'leaky'],
        ]);
        expect(libraryEdgePoint({ design: example }, 'dock-pass')).not.toHaveProperty('id');
        expect(libraryEdgePoint({ design: example }, 'gone')).toBeUndefined();
    });
});

describe('quickCreated', () => {
    it('needs only a name, and makes a good one from the good button', () => {
        expect(quickCreated({ name: ' A Key ', playerText: '', save: false }, false)).toEqual({
            edgePoint: { name: 'A Key', playerText: '', gmTruth: '', kind: 'good' },
            save: false,
        });
    });

    it('makes a cursed one from the poisoned button unless another poison is picked', () => {
        expect(quickCreated({ name: 'A Key' }, true)?.edgePoint.kind).toBe('cursed');
        expect(quickCreated({ name: 'A Key', kind: 'dud' }, true)?.edgePoint.kind).toBe('dud');
        expect(
            quickCreated({ name: 'A Key', kind: 'leaky', hiddenAp: 2, when: 'gained' }, true)?.edgePoint,
        ).toMatchObject({
            kind: 'leaky',
            hiddenAp: { amount: 2, when: 'gained' },
        });
    });

    it('keeps the restriction, the holder and the save choice', () => {
        expect(quickCreated({ name: 'A Key', restriction: 'Only on doors', holder: 'pc1', save: true }, false)).toEqual(
            {
                edgePoint: {
                    name: 'A Key',
                    playerText: '',
                    gmTruth: '',
                    kind: 'good',
                    restriction: { text: 'Only on doors', targets: [] },
                },
                holder: 'pc1',
                save: true,
            },
        );
    });

    it('makes nothing without a name, or a leaky one without its hidden AP', () => {
        expect(quickCreated({ name: '  ' }, false)).toBeUndefined();
        expect(quickCreated({ name: 'A Key', kind: 'leaky', hiddenAp: null }, true)).toBeUndefined();
        expect(quickCreated({ name: 'A Key', kind: 'leaky', hiddenAp: '' }, true)).toBeUndefined();
        expect(quickCreated({ name: 'A Key', kind: 'leaky', hiddenAp: 0 }, true)).toBeUndefined();
        expect(quickCreated({ name: 'A Key', kind: 'leaky', hiddenAp: 1 }, true)?.edgePoint).toMatchObject({
            hiddenAp: { amount: 1 },
        });
    });
});
