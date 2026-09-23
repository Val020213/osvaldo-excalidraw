import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, SESSION_TTL_MS, checkPassword, createSessionToken } from "@/lib/auth";

// Only same-origin paths, so the login form can't be used as an open redirect.
function safeNext(value: FormDataEntryValue | null): string {
  const next = typeof value === "string" ? value : "/";
  return next.startsWith("/") && !next.startsWith("//") ? next : "/";
}

export async function POST(request: NextRequest) {
  const form = await request.formData();
  const password = form.get("password");
  const next = safeNext(form.get("next"));

  if (typeof password !== "string" || !(await checkPassword(password))) {
    // Slow down guessing a little; use a long random ADMIN_PASSWORD regardless.
    await new Promise((r) => setTimeout(r, 1000));
    const url = new URL("/login", request.url);
    url.searchParams.set("error", "1");
    url.searchParams.set("next", next);
    return NextResponse.redirect(url, 303);
  }

  const response = NextResponse.redirect(new URL(next, request.url), 303);
  response.cookies.set(SESSION_COOKIE, await createSessionToken(), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL_MS / 1000,
  });
  return response;
}
