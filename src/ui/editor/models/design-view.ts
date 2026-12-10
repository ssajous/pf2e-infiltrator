/** What the design page's view mode shows on one client: the design, or a notice that only a GM reads it. */
export type DesignView<Content> = { gmOnly: true } | ({ gmOnly: false } & Content);

/**
 * What the design page's view mode shows, decided on each client as it is drawn. A design is the GM's: what it
 * holds, what the design check finds (which names its elements and Edge Point library entries) and the feasibility
 * estimate are read only when a GM draws the page. Anyone else who can open it, such as a player who owns a journal
 * shared by mistake, gets a notice, and nothing of the design is read for them.
 */
export const designView = <Content extends object>(gm: boolean, content: () => Content): DesignView<Content> =>
    gm ? { gmOnly: false, ...content() } : { gmOnly: true };
