// The API token (D8) lives only in this browser. Storage can be unavailable (private mode).
const KEY = 'eightless.apiToken';

export function readApiToken(): string | undefined {
  try {
    return localStorage.getItem(KEY) ?? undefined;
  } catch {
    return undefined;
  }
}

export function writeApiToken(token: string | undefined): void {
  try {
    if (token === undefined) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, token);
  } catch {
    // Without storage the token lasts until reload; the prompt asks again.
  }
}
