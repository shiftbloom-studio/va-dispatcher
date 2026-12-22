import { membersSchema, type Member } from "@/lib/api/schemas";
import type { ApiCaller } from "@/lib/api/use-api";

/** Loads every member of the airline; the API returns at most 100 per page. */
export async function fetchAllMembers(
  api: ApiCaller,
): Promise<{ items: Member[] }> {
  const items: Member[] = [];
  let cursor: string | null = null;
  do {
    const path: string = cursor
      ? `/members?cursor=${encodeURIComponent(cursor)}`
      : "/members";
    const page = await api(path, { schema: membersSchema });
    items.push(...page.items);
    cursor = page.nextCursor;
  } while (cursor);
  return { items };
}
