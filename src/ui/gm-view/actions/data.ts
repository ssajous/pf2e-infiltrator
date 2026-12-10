import type { GmView } from '../gm-view';

/** A GM view button's handler: `this` is the view, `target` the button with its data attributes. */
export type GmViewAction = ApplicationClickAction<GmView>;

/** The parts a picker can redraw, as Full view names them (`GmView.partShowing`). */
export type GmViewPart = 'left' | 'right' | 'preparation';

/** A data attribute of the clicked control. A missing one reads as an empty string. */
export const dataOf = (target: HTMLElement, key: string): string => target.dataset[key] ?? '';

/** A data attribute that holds a number. */
export const numberOf = (target: HTMLElement, key: string): number => Number(dataOf(target, key));

/** A data attribute that holds `true` or `false`. */
export const flagOf = (target: HTMLElement, key: string): boolean => dataOf(target, key) === 'true';

/** An optional data attribute: undefined when missing or empty. */
export const optionalOf = (target: HTMLElement, key: string): string | undefined => dataOf(target, key) || undefined;

/**
 * Picks a value for a key in one of the view's own maps, or unpicks it when it is already picked, and redraws only
 * the part that shows it in the window's layout.
 */
export async function toggleIn(
    view: GmView,
    map: Map<string, string>,
    key: string,
    value: string,
    part: GmViewPart,
): Promise<void> {
    if (map.get(key) === value) map.delete(key);
    else map.set(key, value);
    await view.render({ parts: [view.partShowing(part)] });
}
