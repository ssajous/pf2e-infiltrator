// pf2e does not expose its level-based DC helper to modules, so the tables live here. Source: GM Core pg. 53,
// Difficulty Classes (https://2e.aonprd.com/Rules.aspx?ID=2627), as recorded in the pf2e-infiltration skill's
// dc-guide.md. The page number is the one the pf2e system's own GM Screen journal gives for both tables
// (Compendium.pf2e.journals.JournalEntry.S55aqwWIzpQRFhcq, pages "DCs by Level" and "DC Adjustments").

/** Level-Based DCs table: the index is the level, from 0 to 25. */
const LEVEL_DCS = [
    14, 15, 16, 18, 19, 20, 22, 23, 24, 26, 27, 28, 30, 31, 32, 34, 35, 36, 38, 39, 40, 42, 44, 46, 48, 50,
] as const;

const HIGHEST_TABLE_LEVEL = LEVEL_DCS.length - 1;

/** The level-based DC. A level outside the table uses its nearest row. */
export function levelDc(level: number): number {
    return LEVEL_DCS[Math.min(Math.max(Math.trunc(level), 0), HIGHEST_TABLE_LEVEL)];
}

/**
 * DC Adjustments table. `standard` is the unadjusted DC, the word the Infiltration rules use for it (GM Core pg. 196
 * to 199, Obstacles, https://2e.aonprd.com/Rules.aspx?ID=3062).
 */
export const DC_ADJUSTMENTS = {
    incrediblyEasy: -10,
    veryEasy: -5,
    easy: -2,
    standard: 0,
    hard: 2,
    veryHard: 5,
    incrediblyHard: 10,
} as const;

export type DcAdjustment = keyof typeof DC_ADJUSTMENTS;
