// Every picker the GM view draws (`select[data-choice]`), and whether it names what it picks for with `data-key`. The
// window's one change listener dispatches on this table, and a test reads the templates against it, so a template and
// its handler cannot drift apart unnoticed.
export const PICKERS = {
    trigger: { keyed: false },
    timer: { keyed: false },
    successes: { keyed: true },
    libraryHolder: { keyed: true },
    showTo: { keyed: true },
    followUp: { keyed: true },
    holder: { keyed: true },
} as const;

export type Picker = keyof typeof PICKERS;

export const isPicker = (choice: string): choice is Picker => Object.hasOwn(PICKERS, choice);
