// Hand-written declarations for the parts of the pf2e system (8.7.0) this module reads. Paths are relative to the pf2e
// repository root.

/** `src/module/actor/party/document.ts`. */
interface Pf2ePartyActor extends foundry.documents.Actor {
    /** Every member actor, sorted by name. It can include familiars and NPCs as well as characters. */
    readonly members: foundry.documents.Actor[];
}

/** `src/scripts/config/index.ts`. Labels are localization keys. */
interface Pf2eConfig {
    skills: Record<string, { label: string }>;
    saves: Record<string, string>;
}

/** `src/module/actor/actions/types.ts`. */
interface Pf2eAction {
    name: string;
    variants: { get(slug: string): { name: string } | undefined };
}

/** `src/scripts/set-game-pf2e.ts`. */
interface Pf2eGame {
    actions: { get(slug: string): Pf2eAction | undefined };
    system: { sluggify(text: string): string };
}
