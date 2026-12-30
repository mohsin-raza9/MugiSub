import { auth } from "@/lib/auth";
import { assertProductionAuthURL } from "@/lib/auth-config";
import { toNextJsHandler } from "better-auth/next-js";
import { databaseUnavailableResponse, isTransientDatabaseError } from "@/lib/database-errors";

const handlers = toNextJsHandler(auth);

async function handleAuthRequest(handler: (request: Request) => Promise<Response>, request: Request) {
  try {
    assertProductionAuthURL();
    return await handler(request);
  } catch (error) {
    if (isTransientDatabaseError(error)) return databaseUnavailableResponse();
    throw error;
  }
}

export function GET(request: Request) {
  return handleAuthRequest(handlers.GET, request);
}

export function POST(request: Request) {
  return handleAuthRequest(handlers.POST, request);
}
