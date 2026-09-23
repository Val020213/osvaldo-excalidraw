import { cookies } from "next/headers";
import { SESSION_COOKIE, verifySessionToken } from "./auth";

// Server-side guard for route handlers and server actions. The proxy already
// blocks unauthenticated requests; this is the second line of defence.
export async function isAuthenticated(): Promise<boolean> {
  const store = await cookies();
  return verifySessionToken(store.get(SESSION_COOKIE)?.value);
}

export async function requireAuth(): Promise<void> {
  if (!(await isAuthenticated())) throw new Error("Unauthorized");
}
