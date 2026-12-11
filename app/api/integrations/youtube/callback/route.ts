import { cookies } from "next/headers";
import { currentUser } from "@/lib/auth";
import { ensureIntegrations } from "@/lib/automation-core";
import { safeEqual } from "@/lib/crypto";
import { mutate } from "@/lib/db";
import { connectWithCode, YT_CALLBACK, YtError } from "@/lib/yt-api";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const base = process.env.APP_URL || url.origin;
  const back = (msg: string) => Response.redirect(`${base}/admin/social?p=youtube&yt=${encodeURIComponent(msg)}`);
  const jar = await cookies();
  const state = jar.get("yt_state")?.value ?? "";
  jar.delete("yt_state");
  const me = await currentUser();
  if (me?.role !== "admin") return Response.redirect(`${base}/login?next=/admin/social?p=youtube`);
  if (url.searchParams.get("error")) return back("cancelled");
  const code = url.searchParams.get("code");
  if (!code || !state || !safeEqual(state, url.searchParams.get("state") ?? "")) return back("failed");
  try {
    await connectWithCode(code, `${base}${YT_CALLBACK}`, me.name);
    return back("connected");
  } catch (e) {
    console.error("[youtube connect]", e instanceof Error ? e.message : e);
    // The reason is saved and shown on the tab, so the URL never carries free text.
    const reason = e instanceof YtError ? e.message : "Could not connect to Google. Try again.";
    await mutate((d) => { ensureIntegrations(d).youtube.error = reason; });
    return back("failed");
  }
}
