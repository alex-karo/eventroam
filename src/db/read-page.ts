export type Page = { offset?: number; limit?: number };

export function pageResult<T>(items: T[], offset: number, total: number) {
  const end = offset + items.length;
  return { items, total, nextOffset: end < total ? end : null };
}
