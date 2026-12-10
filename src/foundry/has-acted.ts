/** Who has acted this round after one PC is marked as having acted, or not. The order PCs acted in is kept. */
export function withActed(hasActed: readonly string[], pc: string, acted: boolean): string[] {
    const others = hasActed.filter((id) => id !== pc);
    return acted ? [...others, pc] : others;
}
