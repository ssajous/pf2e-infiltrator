import type { Replay } from './replay';

/** Sets a flag the design defines. A flag it does not define is left alone. */
export function setFlag(replay: Replay, flag: string, value: boolean): void {
    const { flags } = replay.ledger;
    if (!flags.has(flag) || flags.get(flag) === value) return;
    flags.set(flag, value);
    replay.changes.push({ kind: 'flag', flag, value });
}
