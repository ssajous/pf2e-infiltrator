/** Runs a task once every earlier task with the same key has settled, and resolves to its result. */
export type KeyedQueue = <Result>(key: string, task: () => Promise<Result>) => Promise<Result>;

/**
 * A queue per key. ApplicationV2 runs click handlers concurrently, so without it two quick clicks would each read the
 * run's log before the other's update arrived, stamp the same sequence number, and replay in id order rather than
 * click order. A task that fails does not hold up the ones after it.
 */
export function keyedQueue(): KeyedQueue {
    const tails = new Map<string, Promise<unknown>>();
    return (key, task) => {
        const previous = tails.get(key) ?? Promise.resolve();
        const result = previous.then(task, task);
        const settled = result.catch(() => undefined);
        tails.set(key, settled);
        void settled.then(() => {
            if (tails.get(key) === settled) tails.delete(key);
        });
        return result;
    };
}
