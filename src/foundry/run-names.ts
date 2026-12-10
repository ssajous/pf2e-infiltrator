/**
 * A run journal's name: the plain one while no journal has it and no numbered one exists, else one more than the
 * highest number taken, so a number is never given twice even after an earlier run is deleted. Numbering looks at every
 * journal's name, not only the runs of one design, so two designs of the same name never give two runs one name.
 */
export function freeName(plain: string, numbered: (number: number) => string, taken: ReadonlySet<string>): string {
    const FIRST_NUMBER = 2;
    let highest = 0;
    // No number can be higher than the count of names taken plus the first number, so the search ends there.
    for (let number = FIRST_NUMBER; number <= taken.size + FIRST_NUMBER; number += 1) {
        if (taken.has(numbered(number))) highest = number;
    }
    if (highest === 0) return taken.has(plain) ? numbered(FIRST_NUMBER) : plain;
    return numbered(highest + 1);
}
