import { type Notes, note } from './notes';

// The characters idSchema allows (src/rules/schema/common.ts). The source module makes its ids with Foundry's
// randomID, which already fits, but its built-in breakpoints and preparation activities use ids of its own.
const NOT_ALLOWED = /[^A-Za-z0-9_-]+/g;
const LEADING_SEPARATORS = /^[-_]+/;

const safe = (raw: string): string => raw.replace(NOT_ALLOWED, '-').replace(LEADING_SEPARATORS, '');

/** Hands out an id from candidates taken from the source, unique among those it has handed out. */
export type Allocate = (...candidates: string[]) => string;

/**
 * Gives out ids unique among those it has given: the first candidate that is safe and free, or else the first one
 * with a number added. A change from the first candidate is noted, so the GM can find the element again: on `owner`
 * when the ids are its options', else on the element that got the id.
 */
export function idAllocator(notes: Notes, fallback: string, owner?: string): Allocate {
    const taken = new Set<string>();
    const claim = (id: string): string => {
        taken.add(id);
        return id;
    };
    return (...candidates) => {
        const usable = candidates.map(safe).filter((id) => id !== '');
        const base = usable[0] ?? fallback;
        const free = usable.find((id) => !taken.has(id));
        let id = free ?? base;
        for (let count = 2; taken.has(id); count++) id = `${base}-${count}`;
        if (id !== candidates[0]) notes.push(note('idChanged', owner ?? id, { from: candidates[0], to: id }));
        return claim(id);
    };
}
