export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/db/client";
import { requireFinanceAdmin } from "@/lib/bling/auth";

/** Alíquota de imposto sobre o faturamento (ex.: Simples Nacional). Somente administradores. */
export async function PUT(req: NextRequest) {
  const auth = await requireFinanceAdmin();
  if (auth.error) return auth.error;
  const { taxRate } = await req.json().catch(() => ({}));
  const rate = Number(taxRate);
  if (!Number.isFinite(rate) || rate < 0 || rate > 60) return NextResponse.json({ error: "Alíquota inválida (0 a 60%)" }, { status: 400 });
  await db.execute(sql`
    INSERT INTO fin_settings (account_id, tax_rate, updated_by, updated_at) VALUES (${auth.accountId}, ${rate}, ${auth.user.name}, now())
    ON CONFLICT (account_id) DO UPDATE SET tax_rate = EXCLUDED.tax_rate, updated_by = EXCLUDED.updated_by, updated_at = now()`);
  return NextResponse.json({ ok: true });
}
