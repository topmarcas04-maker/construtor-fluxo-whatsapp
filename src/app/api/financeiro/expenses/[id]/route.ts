export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/db/client";
import { requireFinanceAdmin } from "@/lib/bling/auth";
import { expenseValues } from "@/lib/bling/expenses";

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireFinanceAdmin();
  if (auth.error) return auth.error;
  const { id } = await params;
  const v = expenseValues(await req.json().catch(() => ({})));
  if ("error" in v) return NextResponse.json({ error: v.error }, { status: 400 });
  const r = await db.execute(sql`
    UPDATE fin_expenses SET expense_date = ${v.date}, category = ${v.category}, description = ${v.description},
      amount = ${v.amount}, recurring = ${v.recurring}, end_date = ${v.endDate}
    WHERE id = ${id} AND account_id = ${auth.accountId} RETURNING id`);
  if (!r.rows.length) return NextResponse.json({ error: "Custo não encontrado" }, { status: 404 });
  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireFinanceAdmin();
  if (auth.error) return auth.error;
  const { id } = await params;
  await db.execute(sql`DELETE FROM fin_expenses WHERE id = ${id} AND account_id = ${auth.accountId}`);
  return NextResponse.json({ ok: true });
}
