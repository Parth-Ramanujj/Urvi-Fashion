import { NextResponse } from "next/server";
import { processMetaWebhook, verifyMetaChallenge, verifyMetaSignature } from "@/lib/integrations";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY = 512 * 1024;

/** Meta's one-time handshake when the admin saves the Callback URL + Verify token in their Meta app. */
export async function GET(req: Request) {
  const challenge = verifyMetaChallenge(new URL(req.url));
  if (challenge === null) return new NextResponse("Verify token does not match", { status: 403 });
  return new NextResponse(challenge, { status: 200, headers: { "content-type": "text/plain" } });
}

/** WhatsApp, Messenger and Instagram events, signed with the app secret. */
export async function POST(req: Request) {
  const declared = Number(req.headers.get("content-length") || 0);
  if (declared > MAX_BODY) return NextResponse.json({ ok: false, error: "Payload too large" }, { status: 413 });
  const raw = await req.text();
  if (raw.length > MAX_BODY) return NextResponse.json({ ok: false, error: "Payload too large" }, { status: 413 });
  if (!verifyMetaSignature(raw, req.headers.get("x-hub-signature-256"))) {
    return NextResponse.json({ ok: false, error: "Invalid signature" }, { status: 401 });
  }
  let body: unknown;
  try {
    body = JSON.parse(raw || "{}");
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }
  try {
    return NextResponse.json({ ok: true, ...(await processMetaWebhook(body)) });
  } catch (e) {
    console.error("[meta webhook]", e);
    // 500 makes Meta retry the delivery later.
    return NextResponse.json({ ok: false, error: "Webhook processing failed" }, { status: 500 });
  }
}
