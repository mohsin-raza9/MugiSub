export function isExpectedAuthCancellation(error: unknown) {
  if (!error || typeof error !== 'object') return false;
  const candidate = error as { name?: unknown; message?: unknown };
  const name = typeof candidate.name === 'string' ? candidate.name : '';
  const message = typeof candidate.message === 'string' ? candidate.message : '';
  return name === 'AbortError' || /signal is aborted without reason/i.test(message);
}

export function createAuthFetch(fetchImpl: typeof fetch = fetch): typeof fetch {
  return async (input, init) => {
    try {
      return await fetchImpl(input, init);
    } catch (error) {
      if (isExpectedAuthCancellation(error)) {
        return new Response(null, { status: 204, statusText: 'Request cancelled' });
      }
      throw error;
    }
  };
}
