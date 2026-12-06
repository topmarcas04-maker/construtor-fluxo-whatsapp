export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/db/client";
import { pushCostToBling } from "@/lib/bling/client";
import { requireFinanceAdmin } from "@/lib/bling/auth";

/** Corrige o custo de um produto. Somente administradores. Opcionalmente envia para o Bling. */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireFinanceAdmin();
  if (auth.error) return auth.error;
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  if (body.cardFee !== undefined && body.cost === undefined && !body.reset) {
    const fee = Number(body.cardFee);
    if (!Number.isFinite(fee) || fee < 0 || fee > 1_000_000) return NextResponse.json({ error: "Taxa inválida" }, { status: 400 });
    const r = await db.execute(sql`UPDATE fin_products SET card_fee = ${fee}, cost_updated_by = ${auth.user.name}, cost_updated_at = now()
      WHERE id = ${id} AND account_id = ${auth.accountId} RETURNING id`);
    if (!r.rows.length) return NextResponse.json({ error: "Produto não encontrado" }, { status: 404 });
    return NextResponse.json({ ok: true });
  }
  const reset = body.reset === true;
  const cost = Number(body.cost);
  if (!reset && (!Number.isFinite(cost) || cost < 0 || cost > 10_000_000)) {
    return NextResponse.json({ error: "Custo inválido" }, { status: 400 });
  }
  const cur = await db.execute(sql`SELECT * FROM fin_products WHERE id = ${id} AND account_id = ${auth.accountId}`);
  const p = cur.rows[0] as Record<string, unknown> | undefined;
  if (!p) return NextResponse.json({ error: "Produto não encontrado" }, { status: 404 });

  const newCost = reset ? Number(p.bling_cost) : cost;
  let blingStatus: string | null = reset ? "Voltou ao custo do Bling" : null;
  if (!reset && body.pushToBling) {
    try {
      blingStatus = await pushCostToBling(auth.accountId, Number(p.bling_id), newCost);
    } catch (e) {
      blingStatus = `Não atualizou no Bling: ${e instanceof Error ? e.message : "erro"}`;
    }
  }
  const pushed = blingStatus === "Atualizado no Bling";
  await db.execute(sql`
    UPDATE fin_products SET cost = ${newCost},
      cost_source = ${reset || pushed ? "BLING" : "MANUAL"},
      bling_cost = CASE WHEN ${pushed} THEN ${newCost} ELSE bling_cost END,
      cost_updated_by = ${auth.user.name}, cost_updated_at = now()
    WHERE id = ${id}`);
  await db.execute(sql`
    INSERT INTO fin_cost_log (account_id, product_id, old_cost, new_cost, user_name, bling_status)
    VALUES (${auth.accountId}, ${id}, ${Number(p.cost)}, ${newCost}, ${auth.user.name}, ${blingStatus})`);
  return NextResponse.json({ ok: true, blingStatus });
}
