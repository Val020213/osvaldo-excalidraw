import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { authorizeMcpRequest } from "@/lib/mcp-auth";
import { createDrawingMcpServer } from "@/lib/mcp-server";

export async function POST(request: Request) {
  const origin = authorizeMcpRequest(request);
  if (typeof origin !== "string") return origin;

  const server = createDrawingMcpServer(origin);
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  try {
    await server.connect(transport);
    return await transport.handleRequest(request);
  } finally {
    await server.close();
  }
}

export async function GET(request: Request) {
  const origin = authorizeMcpRequest(request);
  return typeof origin === "string" ? new Response(null, { status: 405, headers: { Allow: "POST" } }) : origin;
}

export const DELETE = GET;
