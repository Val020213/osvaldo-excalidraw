import { createHash, timingSafeEqual } from "node:crypto";

export function authorizeMcpRequest(request: Request): string | Response {
  const secret = process.env.EXCALIDRAW_MCP_TOKEN;
  const bearer = /^Bearer ([^\s]+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
  const digest = (value: string) => createHash("sha256").update(value).digest();
  if (!secret || secret.length < 32 || !bearer || !timingSafeEqual(digest(bearer), digest(secret))) {
    return Response.json({ error: "Unauthorized" }, {
      status: 401,
      headers: { "WWW-Authenticate": 'Bearer realm="Excalidraw MCP"', "Cache-Control": "no-store" },
    });
  }
  const configured = process.env.EXCALIDRAW_MCP_ORIGIN;
  let trustedOrigin = new URL(request.url).origin;
  if (configured) {
    try {
      const url = new URL(configured);
      if (!["http:", "https:"].includes(url.protocol) || url.origin + "/" !== url.href) throw new Error();
      trustedOrigin = url.origin;
    } catch {
      return Response.json({ error: "Invalid MCP origin configuration" }, { status: 503 });
    }
  }
  const origin = request.headers.get("origin");
  if (origin !== null && origin !== trustedOrigin) {
    return Response.json({ error: "Origin not allowed" }, { status: 403 });
  }
  return trustedOrigin;
}
