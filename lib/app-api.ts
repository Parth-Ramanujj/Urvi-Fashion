import "server-only";

// Request guards shared by the mobile-app JSON routes (app/api/app/**). Route handlers don't get the Origin check and
// body-size cap that Next gives server actions, so they are done here.

export const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });

/**
 * CSRF guard for POSTs: the media type must be exactly application/json (forces a browser CORS preflight), and a
 * browser Origin, when sent, must be this host. The Flutter app sends no Origin header.
 */
export function badRequestSource(req: Request): Response | null {
  const type = req.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  if (type !== "application/json") return json({ ok: false, error: "Expected JSON" }, 415);
  const origin = req.headers.get("origin");
  if (origin) {
    let ok = false;
    try {
      ok = new URL(origin).host === (req.headers.get("x-forwarded-host") ?? req.headers.get("host"));
    } catch { /* malformed Origin */ }
    if (!ok) return json({ ok: false, error: "Cross-site request blocked" }, 403);
  }
  return null;
}

/** Reads a JSON body of at most `limit` bytes without buffering anything larger. Returns null if too big or invalid. */
export async function readJson(req: Request, limit: number): Promise<{ args?: unknown[] } | "too_large" | null> {
  if (Number(req.headers.get("content-length") ?? 0) > limit) return "too_large";
  const reader = req.body?.getReader();
  if (!reader) return {};
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel().catch(() => {});
      return "too_large";
    }
    chunks.push(value);
  }
  try {
    const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    return body && typeof body === "object" ? body : {};
  } catch {
    return null;
  }
}

/** Runs a whitelisted action with the request's args and turns the outcome into the standard {ok,...} reply. */
export async function runAction(fn: (...args: unknown[]) => Promise<unknown>, body: { args?: unknown[] }) {
  try {
    const out = await fn(...(Array.isArray(body.args) ? body.args : []));
    return json(out && typeof out === "object" && "ok" in out ? out : { ok: true, data: out ?? null });
  } catch (e) {
    // Malformed arguments (e.g. null where a list is expected) are the caller's fault, not a server error.
    if (e instanceof TypeError) return json({ ok: false, error: "Invalid request" }, 400);
    console.error(e);
    return json({ ok: false, error: "Something went wrong" }, 500);
  }
}
