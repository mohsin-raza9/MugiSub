import { createAuthClient } from "better-auth/react";
import { inferAdditionalFields, usernameClient, adminClient } from "better-auth/client/plugins";
import type { auth } from "./auth";
import { createAuthFetch } from './auth-fetch';

export const authClient = createAuthClient({
  fetchOptions: {
    customFetchImpl: createAuthFetch(),
  },
  plugins: [
    inferAdditionalFields<typeof auth>(),
    usernameClient(),
    adminClient(),
  ],
});
