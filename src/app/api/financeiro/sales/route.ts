export const dynamic = "force-dynamic";
export const maxDuration = 300;
import { NextRequest, NextResponse } from "next/server";
import { syncSales } from "@/lib/bling/sales";
import { requireFinanceAdmin } from "@/lib/bling/auth";

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Atualiza do Bling as vendas (pedidos + notas) do período escolhido */
export async function POST(req: NextRequest) {
  const auth = await requireFinanceAdmin();
  if (auth.error) return auth.error;
  const { from, to } = await req.json().catch(() => ({}));
  if (!DATE.test(from || "") || !DATE.test(to || "") || from > to) {
    return NextResponse.json({ error: "Período inválido" }, { status: 400 });
  }
  if ((Date.parse(to) - Date.parse(from)) / 86400000 > 400) {
    return NextResponse.json({ error: "Escolha um período de até 1 ano por vez" }, { status: 400 });
  }
  try {
    const total = await syncSales(auth.accountId, from, to);
    return NextResponse.json({ ok: true, total });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Erro ao buscar vendas" }, { status: 502 });
  }
}
