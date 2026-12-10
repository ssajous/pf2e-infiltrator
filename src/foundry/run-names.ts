/** Stands in for the number while the numbered name's pattern is read from the language file. */
const NUMBER_MARK = '\u0000';
const FIRST_NUMBER = 2;

/**
 * A run journal's name: the plain one while neither it nor any numbered one is taken, else one past the highest number
 * in use. Every journal's name counts, not only the runs of one design, so two designs of the same name never give
 * two runs one name. A number is given again only once no journal has it or a higher one.
 */
export function freeName(plain: string, numbered: (number: string) => string, taken: ReadonlySet<string>): string {
    const [before, after = ''] = numbered(NUMBER_MARK).split(NUMBER_MARK);
    const numbers = [...taken].flatMap((name) => {
        if (!name.startsWith(before) || !name.endsWith(after)) return [];
        const digits = name.slice(before.length, name.length - after.length);
        return /^\d+$/.test(digits) ? [Number(digits)] : [];
    });
    const highest = Math.max(0, ...numbers);
    if (highest === 0) return taken.has(plain) ? numbered(String(FIRST_NUMBER)) : plain;
    return numbered(String(Math.max(highest + 1, FIRST_NUMBER)));
}
