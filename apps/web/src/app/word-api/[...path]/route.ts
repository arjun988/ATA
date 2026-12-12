import { NextRequest } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Fixed server-side upstream, deliberately limited to the Word pane's API surface.
async function proxy(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const path = (await context.params).path.join("/");
  const allowed = request.method === "GET"
    ? /^(auth\/me|cases|studio\/matters\/[\da-f-]+\/drafts(?:\/[\da-f-]+)?)$/i.test(path)
    : /^(auth\/(login|refresh)|studio\/matters\/[\da-f-]+\/drafts)$/i.test(path);
  if (!allowed) return new Response("Not found", { status: 404 });
  const origin = process.env.WORD_API_ORIGIN || "http://localhost:8000";
  const headers = new Headers({ "Content-Type": "application/json" });
  const authorization = request.headers.get("authorization");
  if (authorization) headers.set("Authorization", authorization);
  try {
    const body = request.method === "GET" ? undefined : await request.text();
    if (body && body.length > 250000) return new Response("Request too large", { status: 413 });
    const response = await fetch(`${origin}/api/${path}${request.nextUrl.search}`, {
      method: request.method, headers, body, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(20000),
    });
    return new Response(await response.arrayBuffer(), { status: response.status, headers: {
      "Content-Type": response.headers.get("content-type") || "application/json",
      "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff",
    } });
  } catch { return Response.json({ detail: "The A.T.A. API is unavailable. Retry after checking your connection." }, { status: 502 }); }
}

export const GET = proxy;
export const POST = proxy;
