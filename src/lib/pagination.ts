export const MAX_PAGE_SIZE = 100;
export const DEFAULT_PAGE_SIZE = 50;

export function readPagination(url: string) {
  const params = new URL(url).searchParams;
  const rawPage = params.get("page") ?? "1";
  const rawSize = params.get("pageSize") ?? String(DEFAULT_PAGE_SIZE);
  if (!/^[1-9]\d{0,7}$/.test(rawPage) || !/^[1-9]\d{0,6}$/.test(rawSize)) return null;
  const page = Number(rawPage);
  const pageSize = Math.min(MAX_PAGE_SIZE, Number(rawSize));
  if (!Number.isSafeInteger(page * pageSize) || page > 1_000_000) return null;
  return { page, pageSize, skip: (page - 1) * pageSize, take: pageSize };
}

export function paginationHeaders(total: number, page: number, pageSize: number) {
  return {
    "X-Total-Count": String(total),
    "X-Page": String(page),
    "X-Page-Size": String(pageSize),
    "X-Total-Pages": String(Math.ceil(total / pageSize)),
  };
}
