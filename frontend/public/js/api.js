// The only place that talks to the backend. Adds the token and turns every failure into an ApiError.
import { session } from "./session.js";

const TIMEOUT_MS = 15000;

export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status; // 0 = no answer at all (network problem or timeout)
  }
}

// main.js says what to do when the server rejects our token.
let onSessionExpired = () => {};
export const setSessionExpiredHandler = (fn) => { onSessionExpired = fn; };

export async function api(path, { method = "GET", body } = {}) {
  const sentToken = session.token;
  let res;
  try {
    res = await fetch("/api" + path, {
      method,
      headers: {
        ...(body ? { "Content-Type": "application/json" } : {}),
        ...(sentToken ? { Authorization: "Bearer " + sentToken } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new ApiError(0, "Can't reach the server. Check your connection and try again.");
  }

  if (res.status === 204) return null; // success without a body
  const data = await res.json().catch(() => null);

  if (!res.ok) {
    // 401 on a normal request = our token is expired or revoked. (401 on /auth/login is just a wrong
    // password.) The comparison ignores late answers to requests that used a token we already replaced.
    const expired = res.status === 401 && sentToken && sentToken === session.token && !path.startsWith("/auth");
    const error = new ApiError(res.status, data?.error || `Request failed (${res.status})`);
    if (expired) onSessionExpired();
    throw error;
  }
  if (data === null) throw new ApiError(res.status, "The server sent an unreadable answer.");
  return data;
}
