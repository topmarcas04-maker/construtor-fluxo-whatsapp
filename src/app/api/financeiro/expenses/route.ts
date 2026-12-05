export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/db/client";
import { requireFinanceAdmin } from "@/lib/bling/auth";
import { expenseValues, expensesInPeriod } from "@/lib/bling/expenses";

export async function GET(req: NextRequest) {
  const auth = await requireFinanceAdmin();
  if (auth.error) return auth.error;
  const from = req.nextUrl.searchParams.get("from") || "";
  const to = req.nextUrl.searchParams.get("to") || "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) return NextResponse.json({ error: "Período inválido" }, { status: 400 });
  return NextResponse.json(await expensesInPeriod(auth.accountId, from, to));
}

export async function POST(req: NextRequest) {
  const auth = await requireFinanceAdmin();
  if (auth.error) return auth.error;
  const v = expenseValues(await req.json().catch(() => ({})));
  if ("error" in v) return NextResponse.json({ error: v.error }, { status: 400 });
  await db.execute(sql`
    INSERT INTO fin_expenses (account_id, expense_date, category, description, amount, recurring, end_date, created_by)
    VALUES (${auth.accountId}, ${v.date}, ${v.category}, ${v.description}, ${v.amount}, ${v.recurring}, ${v.endDate}, ${auth.user.name})`);
  return NextResponse.json({ ok: true }, { status: 201 });
}
