import { createMcpHandler } from "@modelcontextprotocol/server";
import { authenticateBearerToken, extractBearerToken } from "@/services/auth";
import { buildTwiggyMcpServer } from "@/mcp/server";

export const dynamic = "force-dynamic";

function unauthorizedResponse(message: string): Response {
  return new Response(
    JSON.stringify({
      error: {
        code: "UNAUTHORIZED",
        message,
        how_to_fix:
          "Pass Authorization: Bearer <token>. Get a token from POST /api/eval/token or the /connect page.",
      },
    }),
    {
      status: 401,
      headers: {
        "Content-Type": "application/json",
        "WWW-Authenticate": "Bearer",
      },
    }
  );
}

async function handleMcpRequest(req: Request): Promise<Response> {
  const rawToken = extractBearerToken(req);
  if (!rawToken) {
    return unauthorizedResponse("Missing Bearer token.");
  }
  const user = await authenticateBearerToken(req);
  if (!user) {
    return unauthorizedResponse("Invalid or revoked Bearer token.");
  }

  // Stateless Streamable HTTP with 2025-era fallback left ON ('stateless').
  // Binding user.id via closure guarantees zero cross-user context leakage.
  const handler = createMcpHandler(() => buildTwiggyMcpServer(user.id), {
    legacy: "stateless",
    responseMode: "auto",
  });

  return handler.fetch(req, {
    authInfo: {
      token: rawToken,
      clientId: user.id,
      scopes: ["commerce"],
    },
  });
}

export async function POST(req: Request) {
  return handleMcpRequest(req);
}

export async function GET(req: Request) {
  return handleMcpRequest(req);
}

export async function DELETE(req: Request) {
  return handleMcpRequest(req);
}

export async function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
      "Access-Control-Allow-Headers":
        "Content-Type, Authorization, Mcp-Session-Id, MCP-Protocol-Version",
    },
  });
}
