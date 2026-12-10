// Who can see a card page, worked out from its ownership map without Foundry, so that it can be tested. Foundry's
// levels and whether a user is a GM are passed in.

/** Whom a card is shown to: every player, or the players chosen by user id. */
export type ShownTo = 'everyone' | string[];

export type Ownership = Record<string, number>;

/** Foundry's ownership levels this module uses (`CONST.DOCUMENT_OWNERSHIP_LEVELS`). */
export interface OwnershipLevels {
    none: number;
    observer: number;
}

export interface OwnershipContext {
    levels: OwnershipLevels;
    isGm: (user: string) => boolean;
}

/**
 * The players that observe a page. GMs see every page, and Foundry makes the GM who creates a page its owner, so they
 * are left out.
 */
function observers(ownership: Ownership, { levels, isGm }: OwnershipContext): string[] {
    return Object.entries(ownership)
        .filter(([user, level]) => user !== 'default' && level >= levels.observer && !isGm(user))
        .map(([user]) => user);
}

/**
 * Whom a page is shown to, or undefined when no player can see it. The run journal is observable by everyone, so a
 * page shown to chosen players sets its own default to none rather than inheriting.
 */
export function shownToOf(ownership: Ownership, context: OwnershipContext): ShownTo | undefined {
    if ((ownership.default ?? context.levels.none) >= context.levels.observer) return 'everyone';
    const users = observers(ownership, context);
    return users.length > 0 ? users : undefined;
}

/** The ownership once the page is also shown to `to`. Everyone covers anyone already chosen. */
export function ownershipShownTo(before: Ownership | undefined, to: ShownTo, context: OwnershipContext): Ownership {
    const { none, observer } = context.levels;
    const was = before && shownToOf(before, context);
    if (to === 'everyone' || was === 'everyone') return { default: observer };
    const users = [...new Set([...(was ?? []), ...to])];
    return Object.fromEntries([['default', none], ...users.map((user) => [user, observer])]);
}

/** Whom showing to `to` reaches who could not see the page before, or undefined when it reaches nobody new. */
export function newlyReached(before: ShownTo | undefined, to: ShownTo): ShownTo | undefined {
    if (before === 'everyone') return undefined;
    if (to === 'everyone') return 'everyone';
    const reached = to.filter((user) => !before?.includes(user));
    return reached.length > 0 ? reached : undefined;
}

/** The ownership of a hidden page: no player sees it. */
export const hiddenOwnership = ({ levels }: OwnershipContext): Ownership => ({ default: levels.none });
