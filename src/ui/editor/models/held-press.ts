/**
 * The press of an editor button the GM is holding, until it is released or cancelled. A release acts on it only
 * when the button pressed is gone (a redraw replaced it, so the browser sends its click to no button) and the GM lets
 * go over its replacement, the button with the same id. A cancelled press (the browser took the pointer, for a
 * scroll or a touch gesture) is dropped, so that a later stray release cannot act on it.
 */
export class HeldPress<Press extends { id: string }> {
    #held: { press: Press; isConnected: () => boolean } | undefined;

    hold(press: Press | undefined, isConnected: () => boolean): void {
        this.#held = press && { press, isConnected };
    }

    cancel(): void {
        this.#held = undefined;
    }

    /** The press a release over the element with `overId` acts on, if any. The press is let go either way. */
    release(overId: string | undefined): Press | undefined {
        const held = this.#held;
        this.#held = undefined;
        if (!held || held.isConnected() || !held.press.id) return undefined;
        return overId === held.press.id ? held.press : undefined;
    }
}
