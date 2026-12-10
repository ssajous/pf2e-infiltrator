import type { GmView } from '../gm-view';

/** A GM view button's handler: `this` is the view, `target` the button with its data attributes. */
export type GmViewAction = ApplicationClickAction<GmView>;

/** A data attribute of the clicked control. A missing one reads as an empty string. */
export const dataOf = (target: HTMLElement, key: string): string => target.dataset[key] ?? '';

/** A data attribute that holds a number. */
export const numberOf = (target: HTMLElement, key: string): number => Number(dataOf(target, key));

/** A data attribute that holds `true` or `false`. */
export const flagOf = (target: HTMLElement, key: string): boolean => dataOf(target, key) === 'true';

/** An optional data attribute: undefined when missing or empty. */
export const optionalOf = (target: HTMLElement, key: string): string | undefined => dataOf(target, key) || undefined;

/** The value of the `<select>` in the same block as the clicked control. */
export function selectedIn(target: HTMLElement, block: string): string {
    return target.closest(block)?.querySelector('select')?.value ?? '';
}
