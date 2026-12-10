/**
 * An id in the shape design ids take, made from words: their letters and digits in lower case, joined by hyphens.
 * Words that give nothing to make an id from give `fallback`.
 */
export function idFromName(name: string, fallback: string): string {
    const words =
        name
            .toLowerCase()
            .replace(/'/g, '')
            .match(/[a-z0-9]+/g) ?? [];
    return words.join('-') || fallback;
}

/** The id wanted, or with the first number that makes it one nobody has taken. */
export function freeId(taken: ReadonlySet<string>, wanted: string): string {
    if (!taken.has(wanted)) return wanted;
    for (let copy = 2; ; copy += 1) {
        if (!taken.has(`${wanted}-${copy}`)) return `${wanted}-${copy}`;
    }
}
