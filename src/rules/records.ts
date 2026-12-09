/** Maps the values of a record. Unlike `Object.entries` with `Object.fromEntries`, it keeps the type of the keys. */
export function mapRecord<Key extends string, From, To>(
    record: Record<Key, From>,
    map: (value: From, key: Key) => To,
): Record<Key, To> {
    const mapped = {} as Record<Key, To>;
    for (const key of Object.keys(record) as Key[]) mapped[key] = map(record[key], key);
    return mapped;
}
