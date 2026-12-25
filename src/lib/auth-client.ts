import { createAuthClient } from "better-auth/react";
import { inferAdditionalFields, usernameClient, adminClient } from "better-auth/client/plugins";
import type { auth } from "./auth";

function isAbortError(error: unknown) {
  return error instanceof DOMException
    ? error.name === "AbortError"
    : error instanceof Error && error.name === "AbortError";
}

export const authClient = createAuthClient({
  fetchOptions: {
    customFetchImpl: async (input, init) => {
      try {
        return await fetch(input, init);
      } catch (error) {
        if (init?.signal?.aborted && isAbortError(error)) {
          return new Response(null, { status: 204, statusText: "Request aborted" });
        }
        throw error;
      }
    },
  },
  plugins: [
    inferAdditionalFields<typeof auth>(),
    usernameClient(),
    adminClient(),
  ],
});
