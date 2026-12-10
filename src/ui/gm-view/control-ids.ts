// Stable ids for the GM view's buttons, so that Foundry puts keyboard focus back on the same control after a render
// (`_preSyncPartState` finds the focused element again by its id). Every action re-renders the view, so without
// them a keyboard user would lose their place after each press.

/**
 * Data attributes that say how a control was drawn rather than what it acts on: a toggle flips them, a timer's status
 * moves on, so they are left out of the id, or pressing a control would move its id and lose the focus.
 */
const STATE_KEYS = new Set([
    'action',
    'tooltip',
    'acted',
    'marked',
    'hidden',
    'undone',
    'value',
    'paused',
    'status',
    'startedBy',
    'triggeredBy',
    'needsPc',
    'confirm',
    'rollers',
]);

/** A control's id: its window, its action, and the data attributes that say what it acts on, in a stable order. */
export function controlId(windowId: string, data: Readonly<Record<string, string | undefined>>): string | undefined {
    const action = data.action;
    if (!action) return undefined;
    const what = Object.keys(data)
        .filter((key) => !STATE_KEYS.has(key))
        .sort()
        .map((key) => `${key}=${data[key] ?? ''}`)
        .join('-');
    return `${windowId}-${action}${what ? `-${what}` : ''}`.replace(/[^A-Za-z0-9_-]/g, '_');
}

/**
 * The ids of one part's controls, in document order. The part is in each id, and a control drawn twice in one part
 * (a card's Hide, beside its element and in the list of shown cards) gets a count after its first place, so no two
 * controls of a window share an id.
 */
export function partControlIds(
    scope: string,
    controls: readonly Readonly<Record<string, string | undefined>>[],
): (string | undefined)[] {
    const seen = new Map<string, number>();
    return controls.map((data) => {
        const id = controlId(scope, data);
        if (id === undefined) return undefined;
        const count = (seen.get(id) ?? 0) + 1;
        seen.set(id, count);
        return count === 1 ? id : `${id}-${count}`;
    });
}

/** Gives every action control of a part its stable id. `partId` names the part when `root` is not a part's root. */
function stampPart(windowId: string, part: HTMLElement, partId: string): void {
    const controls = [...part.querySelectorAll<HTMLElement>('[data-action]')];
    const ids = partControlIds(
        `${windowId}-${partId}`,
        controls.map(({ dataset }) => dataset),
    );
    controls.forEach((control, index) => {
        const id = ids[index];
        if (id) control.id = id;
    });
}

/** Stamps a part (`partId` given), or every part of a rendered window (Foundry marks each `data-application-part`). */
export function stampControlIds(windowId: string, root: HTMLElement, partId?: string): void {
    if (partId !== undefined) return stampPart(windowId, root, partId);
    for (const part of root.querySelectorAll<HTMLElement>('[data-application-part]'))
        stampPart(windowId, part, part.dataset.applicationPart ?? '');
}
