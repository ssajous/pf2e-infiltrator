import { MODULE_ID } from '../constants';

/**
 * A template's path as Foundry serves it. Hot reload finds a template by exactly this path
 * (`client/game.mjs`, the `hbs` branch of the hot reload handler).
 */
export const templatePath = (name: string): string => `modules/${MODULE_ID}/templates/${name}`;

/** Data attributes a clicked control carries. Missing ones read as an empty string. */
export const dataOf = (target: HTMLElement, key: string): string => target.dataset[key] ?? '';
