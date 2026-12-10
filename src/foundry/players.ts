// Which users play which PCs: one rule for the whole module. A user plays their assigned character (Foundry's
// `User.character`), as pf2e reads it for the user's own rolls. The cards' "your character" lines, the status strip's
// viewer and a whisper to a PC's players all read it here, so they never disagree about who learns something.
type User = foundry.documents.User;

/** The PCs a user plays. */
export const pcsPlayedBy = (user: User): string[] => (user.character ? [user.character.id] : []);

/** The players, not GMs, who play any of these PCs. */
export const playersOf = (pcs: string[]): string[] =>
    game.users.filter((user) => !user.isGM && pcsPlayedBy(user).some((pc) => pcs.includes(pc))).map(({ id }) => id);
