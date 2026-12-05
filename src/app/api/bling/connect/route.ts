export const dynamic = "force-dynamic";
import { randomBytes } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { BLING_AUTHORIZE_URL, blingConfigured } from "@/lib/bling/client";
import { requireFinanceAdmin } from "@/lib/bling/auth";

export async function GET(req: NextRequest) {
  const auth = await requireFinanceAdmin();
  if (auth.error) return auth.error;
  if (!blingConfigured()) {
    return NextResponse.json({ error: "Configure BLING_CLIENT_ID e BLING_CLIENT_SECRET no Railway." }, { status: 400 });
  }
  const state = randomBytes(16).toString("hex");
  const url = `${BLING_AUTHORIZE_URL}?response_type=code&client_id=${encodeURIComponent(process.env.BLING_CLIENT_ID!)}&state=${state}`;
  const res = NextResponse.redirect(url);
  res.cookies.set("bling_state", `${state}.${auth.accountId}`, { httpOnly: true, secure: true, sameSite: "lax", maxAge: 600, path: "/" });
  void req;
  return res;
}
