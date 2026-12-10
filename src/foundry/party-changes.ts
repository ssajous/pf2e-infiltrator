/** The value at a dotted path of an update's `changed` data, or undefined. */
function at(changed: unknown, path: string[]): unknown {
    return path.reduce<unknown>(
        (value, key) =>
            typeof value === 'object' && value !== null ? (value as Record<string, unknown>)[key] : undefined,
        changed,
    );
}

/**
 * Whether an actor update can change what a run reads of its party: a member's name or level, or who the members
 * are (pf2e 8.7.0 keeps them in `system.details.members` of the party, `src/module/actor/party/document.ts`). Any other
 * update, such as hit points or an item, leaves the run as it is.
 */
export function changesParty(actorType: string, changed: unknown): boolean {
    if (at(changed, ['name']) !== undefined) return actorType === 'party' || actorType === 'character';
    if (actorType === 'party') return at(changed, ['system', 'details', 'members']) !== undefined;
    if (actorType === 'character') return at(changed, ['system', 'details', 'level']) !== undefined;
    return false;
}
