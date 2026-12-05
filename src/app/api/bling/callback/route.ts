export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { exchangeCode } from "@/lib/bling/client";
import { originOf, requireFinanceAdmin } from "@/lib/bling/auth";

export async function GET(req: NextRequest) {
  const origin = originOf(req);
  const back = (msg: string) => NextResponse.redirect(`${origin}/financeiro?bling=${encodeURIComponent(msg)}`);
  const auth = await requireFinanceAdmin();
  if (auth.error) return back("Faça login como administrador e tente de novo");
  const code = req.nextUrl.searchParams.get("code");
  const state = req.nextUrl.searchParams.get("state");
  const [saved, accountId] = (req.cookies.get("bling_state")?.value || "").split(".");
  if (!code || !state || state !== saved || accountId !== auth.accountId) return back("Conexão expirada, clique em conectar de novo");
  try {
    await exchangeCode(auth.accountId, code, origin, auth.user.name);
  } catch (e) {
    return back(e instanceof Error ? e.message : "Erro ao conectar");
  }
  const res = back("ok");
  res.cookies.delete("bling_state");
  return res;
}
