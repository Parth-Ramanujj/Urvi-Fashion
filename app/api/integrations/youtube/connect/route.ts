import { cookies } from "next/headers";
import { currentUser } from "@/lib/auth";
import { newId } from "@/lib/crypto";
import { rawIntegrations } from "@/lib/integration-settings";
import { googleReady, YT_CALLBACK } from "@/lib/yt-api";
import { YT_SCOPES, type YtFeature } from "@/lib/yt-core";

export const dynamic = "force-dynamic";

/** Start Google sign-in for the store's YouTube channel. ?add=upload|manage|revenue asks for one more permission later. */
export async function GET(req: Request) {
  const base = process.env.APP_URL || new URL(req.url).origin;
  const back = (msg: string) => Response.redirect(`${base}/admin/social?p=youtube&yt=${encodeURIComponent(msg)}`);
  const me = await currentUser();
  if (me?.role !== "admin") return Response.redirect(`${base}/login?next=/admin/social?p=youtube`);
  const g = googleReady();
  if (!g.clientId || !g.clientSecret || !g.tokenKey) return back("not_configured");
  const add = new URL(req.url).searchParams.get("add") as YtFeature | null;
  const granted = rawIntegrations().youtube.scopes ?? [];
  const scopes = new Set<string>([...YT_SCOPES.read, ...granted, ...(add && add in YT_SCOPES ? YT_SCOPES[add] : [])]);
  const state = newId(16);
  (await cookies()).set("yt_state", state, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 600, path: "/" });
  const q = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!, redirect_uri: `${base}${YT_CALLBACK}`, response_type: "code", scope: [...scopes].join(" "), state,
    access_type: "offline", include_granted_scopes: "true", prompt: "consent",
  });
  return Response.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${q}`);
}
