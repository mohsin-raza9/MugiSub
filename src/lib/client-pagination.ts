export async function fetchAllPages<T>(path: string, init?: RequestInit): Promise<T[]> {
  const results: T[] = [];
  let page = 1;
  while (true) {
    const separator = path.includes("?") ? "&" : "?";
    const response = await fetch(`${path}${separator}page=${page}&pageSize=100`, init);
    if (!response.ok) throw new Error(`Request failed (${response.status}).`);
    const items = await response.json() as T[];
    if (!Array.isArray(items)) throw new Error("Invalid paginated response.");
    results.push(...items);
    const totalPages = Number(response.headers.get("X-Total-Pages") ?? page);
    if (page >= totalPages || items.length === 0) return results;
    page++;
  }
}
