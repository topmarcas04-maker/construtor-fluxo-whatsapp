export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/db/client";
import { requireFinanceAdmin } from "@/lib/bling/auth";
import { cleanParts, mainPart, partsFee, PAY_LABEL } from "@/lib/bling/fees";
import { listMachines } from "@/lib/simulador/server";

/**
 * Corrige a forma de pagamento de uma venda (pode ser dividida: Pix + cartão etc.).
 * Body: { parts: [{ type, amount, installments }], machineId?, feeAmount? }
 * ou o formato simples { type, installments } (uma forma só, valor total).
 */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireFinanceAdmin();
  if (auth.error) return auth.error;
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const cur = await db.execute(sql`SELECT * FROM fin_sales WHERE id = ${id} AND account_id = ${auth.accountId}`);
  const sale = cur.rows[0] as Record<string, unknown> | undefined;
  if (!sale) return NextResponse.json({ error: "Venda não encontrada" }, { status: 404 });
  const total = Number(sale.total);

  const raw = Array.isArray(body.parts) ? body.parts : [{ type: body.type, amount: total, installments: body.installments }];
  const parsed = cleanParts(raw, total);
  if ("error" in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const parts = parsed.parts;

  const machines = await listMachines(auth.accountId);
  const machine = machines.find((m) => m.id === body.machineId) || machines.find((m) => m.id === sale.fee_machine_id) || machines[0] || null;
  let fee: number;
  if (body.feeAmount !== undefined && body.feeAmount !== null && body.feeAmount !== "") {
    fee = Number(body.feeAmount);
    if (!Number.isFinite(fee) || fee < 0) return NextResponse.json({ error: "Taxa inválida" }, { status: 400 });
  } else {
    fee = partsFee(parts, machine);
  }
  const main = mainPart(parts)!;
  const label = parts.map((p) => PAY_LABEL[p.type] + (p.type === "CREDITO" ? ` ${p.installments}x` : "")).join(" + ");
  await db.execute(sql`
    UPDATE fin_sales SET payment_type = ${main.type}, installments = ${main.installments}, fee_machine_id = ${machine?.id ?? null},
      fee_amount = ${fee}, fee_manual = true, payments = ${JSON.stringify(parts)}::jsonb,
      payment_method = coalesce(payment_method, ${label})
    WHERE id = ${id}`);
  return NextResponse.json({ ok: true, fee });
}
