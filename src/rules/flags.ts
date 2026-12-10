import type { Design } from './schema/design';

/** Every flag as a run finds it before anything has happened. */
export const initialFlags = (design: Design): Map<string, boolean> =>
    new Map(design.flags.map(({ id, initial }) => [id, initial]));
