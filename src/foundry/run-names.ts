/**
 * A name no journal has yet: the plain one, else the first numbered one free, counting from 2. Numbering looks at
 * every journal's name, not only the runs of one design, so two designs of the same name never give two runs one name.
 */
export function freeName(plain: string, numbered: (number: number) => string, taken: ReadonlySet<string>): string {
    if (!taken.has(plain)) return plain;
    let number = 2;
    while (taken.has(numbered(number))) number += 1;
    return numbered(number);
}
