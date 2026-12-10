import { describe, expect, it } from 'vitest';
import { keyedQueue } from '../../src/foundry/write-queue';

/** A fake document update that takes `ms` to come back, and records when it started and ended. */
function slowUpdate(trace: string[], name: string, ms: number): () => Promise<string> {
    return async () => {
        trace.push(`start ${name}`);
        await new Promise((resolve) => setTimeout(resolve, ms));
        trace.push(`end ${name}`);
        return name;
    };
}

describe('keyedQueue', () => {
    it('runs the tasks of one key one after another, in the order they were queued', async () => {
        const queue = keyedQueue();
        const trace: string[] = [];
        const results = await Promise.all([
            queue('run1', slowUpdate(trace, 'failure', 20)),
            queue('run1', slowUpdate(trace, 'end round', 1)),
        ]);
        expect(results).toEqual(['failure', 'end round']);
        expect(trace).toEqual(['start failure', 'end failure', 'start end round', 'end end round']);
    });

    it('lets the tasks of different keys run at the same time', async () => {
        const queue = keyedQueue();
        const trace: string[] = [];
        await Promise.all([queue('run1', slowUpdate(trace, 'a', 20)), queue('run2', slowUpdate(trace, 'b', 1))]);
        expect(trace).toEqual(['start a', 'start b', 'end b', 'end a']);
    });

    it('goes on after a task fails, and passes the failure to its own caller', async () => {
        const queue = keyedQueue();
        const trace: string[] = [];
        const failing = queue('run1', async () => {
            throw new Error('refused');
        });
        const next = queue('run1', slowUpdate(trace, 'next', 1));
        await expect(failing).rejects.toThrow('refused');
        await expect(next).resolves.toBe('next');
    });

    it('lets a task read what the one before it wrote', async () => {
        const queue = keyedQueue();
        const log: number[] = [];
        const append = () =>
            queue('run1', async () => {
                const seq = log.length + 1;
                await new Promise((resolve) => setTimeout(resolve, 5));
                log.push(seq);
            });
        await Promise.all([append(), append(), append()]);
        expect(log).toEqual([1, 2, 3]);
    });
});
