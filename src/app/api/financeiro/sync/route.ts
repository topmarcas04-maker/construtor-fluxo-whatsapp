export const dynamic = "force-dynamic";
export const maxDuration = 120;
import { NextResponse } from "next/server";
import { syncProducts } from "@/lib/bling/client";
import { requireFinanceAdmin } from "@/lib/bling/auth";

/** Puxa os produtos e custos do Bling agora */
export async function POST() {
  const auth = await requireFinanceAdmin();
  if (auth.error) return auth.error;
  try {
    const total = await syncProducts(auth.accountId);
    return NextResponse.json({ ok: true, total });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Erro ao sincronizar" }, { status: 502 });
  }
}
