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

/** Gives every action control in an element its stable id, leaving any id it already has. */
export function stampControlIds(windowId: string, root: HTMLElement): void {
    for (const control of root.querySelectorAll<HTMLElement>('[data-action]')) {
        if (control.id) continue;
        const id = controlId(windowId, control.dataset);
        if (id) control.id = id;
    }
}
