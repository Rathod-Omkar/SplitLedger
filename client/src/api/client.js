const RETRYABLE_STATUSES = new Set([502, 503, 504]);

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function apiFetch(path, options = {}) {
  const {
    body,
    headers,
    timeoutMs = 15000,
    retries = 2,
    ...rest
  } = options;

  let lastError;

  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const res = await fetch(path, {
        credentials: 'include',
        signal: controller.signal,
        headers: {
          ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
          ...headers,
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
        ...rest,
      });

      clearTimeout(timer);
      const data = await res.json().catch(() => null);

      if (!res.ok) {
        const err = new Error(data?.error?.message || `Request failed (${res.status})`);
        err.status = res.status;
        err.code = data?.error?.code;

        if (RETRYABLE_STATUSES.has(res.status) && attempt < retries) {
          lastError = err;
          await delay(1500 * (attempt + 1));
          continue;
        }
        throw err;
      }

      return data;
    } catch (err) {
      clearTimeout(timer);
      const isTransient = err.name === 'AbortError' || err instanceof TypeError;
      if (isTransient && attempt < retries) {
        lastError = new Error('Server is waking up, please wait a moment and try again.');
        await delay(1500 * (attempt + 1));
        continue;
      }
      if (err.name === 'AbortError') {
        throw new Error('Request timed out while waiting for the server. Please try again.');
      }
      throw err;
    }
  }

  throw lastError || new Error('Request failed');
}
