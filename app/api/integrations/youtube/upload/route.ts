import { currentUser } from "@/lib/auth";
import { uploadChunk, YtError } from "@/lib/yt-api";
import { YT_CHUNK } from "@/lib/yt-core";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** One piece of a video upload: the browser sends the bytes here and the server passes them to YouTube, so Google tokens never reach the browser. */
export async function POST(req: Request) {
  const me = await currentUser();
  if (me?.role !== "admin") return Response.json({ error: "Sign in as an admin" }, { status: 401 });
  // Cookie-authenticated POST: only accept it from our own pages.
  const origin = req.headers.get("origin");
  const sameSite = (() => { try { return new URL(origin ?? "").host === req.headers.get("host"); } catch { return false; } })();
  if (!sameSite) return Response.json({ error: "Wrong origin" }, { status: 403 });
  const start = Number(new URL(req.url).searchParams.get("start"));
  if (!Number.isSafeInteger(start) || start < 0) return Response.json({ error: "Bad start" }, { status: 400 });
  const buf = new Uint8Array(await req.arrayBuffer());
  if (!buf.length || buf.length > YT_CHUNK) return Response.json({ error: "Bad piece size" }, { status: 400 });
  try {
    return Response.json(await uploadChunk(start, buf));
  } catch (e) {
    return Response.json({ error: e instanceof YtError ? e.message : "Upload failed. Press Continue to try again." }, { status: 400 });
  }
}
