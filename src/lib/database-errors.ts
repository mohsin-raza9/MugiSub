import { NextResponse } from "next/server";

const outagePattern = /(?:P1001|ETIMEDOUT|connection terminated unexpectedly)/i;

export function isTransientDatabaseError(error: unknown): boolean {
  const pending: unknown[] = [error];
  const visited = new Set<object>();

  while (pending.length) {
    const current = pending.pop();
    if (!current || typeof current !== "object") continue;
    if (visited.has(current)) continue;
    visited.add(current);

    if ("code" in current && typeof current.code === "string" && outagePattern.test(current.code)) return true;
    if ("message" in current && typeof current.message === "string" && outagePattern.test(current.message)) return true;
    if ("cause" in current) pending.push(current.cause);
  }

  return typeof error === "string" && outagePattern.test(error);
}

export function databaseUnavailableResponse() {
  return NextResponse.json(
    { error: "Service temporarily unavailable. Please try again shortly." },
    { status: 503, headers: { "Cache-Control": "no-store" } },
  );
}
