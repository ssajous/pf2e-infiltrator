import { describe, expect, it } from 'vitest';
import { HeldPress } from '../../../src/ui/editor/models/held-press';

const press = { id: 'remove' };

describe('HeldPress', () => {
    it('acts on a release over the replacement of a button a redraw took away', () => {
        const held = new HeldPress<typeof press>();
        held.hold(press, () => false);
        expect(held.release('remove')).toBe(press);
        expect(held.release('remove')).toBeUndefined();
    });

    it('leaves a release to the click while the button pressed is still there, or over another element', () => {
        const held = new HeldPress<typeof press>();
        held.hold(press, () => true);
        expect(held.release('remove')).toBeUndefined();
        held.hold(press, () => false);
        expect(held.release('add')).toBeUndefined();
    });

    it('drops a cancelled press, so that a stray release later does nothing', () => {
        const held = new HeldPress<typeof press>();
        held.hold(press, () => false);
        held.cancel();
        expect(held.release('remove')).toBeUndefined();
    });
});
