export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/db/client";
import { requireFinanceAdmin } from "@/lib/bling/auth";
import { cardFee, PAY_LABEL, type PayType } from "@/lib/bling/fees";
import { listMachines } from "@/lib/simulador/server";

/** Corrige forma de pagamento / taxa da maquininha de uma venda. Somente administradores. */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireFinanceAdmin();
  if (auth.error) return auth.error;
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const cur = await db.execute(sql`SELECT * FROM fin_sales WHERE id = ${id} AND account_id = ${auth.accountId}`);
  const sale = cur.rows[0] as Record<string, unknown> | undefined;
  if (!sale) return NextResponse.json({ error: "Venda não encontrada" }, { status: 404 });

  const type = (body.type as PayType) || "OUTRO";
  if (!(type in PAY_LABEL)) return NextResponse.json({ error: "Forma de pagamento inválida" }, { status: 400 });
  const installments = Math.min(24, Math.max(1, Math.round(Number(body.installments) || 1)));
  const machines = await listMachines(auth.accountId);
  const machine = machines.find((m) => m.id === body.machineId) || null;
  let fee: number;
  if (body.feeAmount !== undefined && body.feeAmount !== null && body.feeAmount !== "") {
    fee = Number(body.feeAmount);
    if (!Number.isFinite(fee) || fee < 0) return NextResponse.json({ error: "Taxa inválida" }, { status: 400 });
  } else {
    fee = cardFee(Number(sale.total), type, installments, machine);
  }
  await db.execute(sql`
    UPDATE fin_sales SET payment_type = ${type}, installments = ${installments}, fee_machine_id = ${machine?.id ?? null},
      fee_amount = ${fee}, fee_manual = true,
      payment_method = coalesce(payment_method, ${PAY_LABEL[type]})
    WHERE id = ${id}`);
  return NextResponse.json({ ok: true, fee });
}
