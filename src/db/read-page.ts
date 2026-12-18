export type Page = { offset?: number; limit?: number };

/** Return a prefix that fits the response. Continue by the number of returned rows. */
export function pageResult<T>(rows: T[], offset: number, total: number) {
  const items: T[] = [];
  let bytes = 0;
  for (const row of rows) {
    const size = Buffer.byteLength(JSON.stringify(row)) + 1;
    if (bytes + size > 24 * 1024) {
      if (!items.length) {
        throw new Error(
          "Record exceeds the result limit. Use query_catalog for selected fields",
        );
      }
      break;
    }
    items.push(row);
    bytes += size;
  }
  const end = offset + items.length;
  return { items, total, nextOffset: end < total ? end : null };
}
