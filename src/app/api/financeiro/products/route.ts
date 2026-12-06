export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/db/client";
import { blingConfigured, getConnection } from "@/lib/bling/client";
import { requireFinanceAdmin } from "@/lib/bling/auth";

export async function GET(req: NextRequest) {
  const auth = await requireFinanceAdmin();
  if (auth.error) return auth.error;
  const conn = await getConnection(auth.accountId);
  const rows = await db.execute(sql`
    SELECT id, bling_id::text AS "blingId", name, sku, price, bling_cost AS "blingCost", cost, cost_source AS "costSource", card_fee AS "cardFee",
      cost_updated_by AS "costUpdatedBy", cost_updated_at AS "costUpdatedAt", synced_at AS "syncedAt"
    FROM fin_products WHERE account_id = ${auth.accountId} AND active ORDER BY name`);
  const from = req.nextUrl.searchParams.get("from");
  const to = req.nextUrl.searchParams.get("to");
  let sold: Record<string, { qty: number; revenue: number }> | null = null;
  if (from && to && /^\d{4}-\d{2}-\d{2}$/.test(from) && /^\d{4}-\d{2}-\d{2}$/.test(to)) {
    const r = await db.execute(sql`
      SELECT p.id, sum(i.qty)::float AS qty, sum(i.total * CASE WHEN t.items > 0 THEN s.total / t.items ELSE 1 END)::float AS revenue
      FROM fin_sales s JOIN fin_sale_items i ON i.sale_id = s.id
      JOIN (SELECT sale_id, sum(total) AS items FROM fin_sale_items GROUP BY sale_id) t ON t.sale_id = s.id
      JOIN LATERAL (
        SELECT fp.id FROM fin_products fp WHERE fp.account_id = s.account_id AND (
          fp.bling_id = i.bling_product_id OR (coalesce(i.sku, '') <> '' AND fp.sku = i.sku) OR upper(trim(fp.name)) = upper(trim(i.name)))
        ORDER BY (fp.bling_id = i.bling_product_id) DESC NULLS LAST LIMIT 1) p ON true
      WHERE s.account_id = ${auth.accountId} AND s.sale_date BETWEEN ${from}::date AND ${to}::date
      GROUP BY p.id`);
    sold = {};
    for (const row of r.rows as { id: string; qty: number; revenue: number }[]) sold[row.id] = { qty: row.qty, revenue: row.revenue };
  }
  const log = await db.execute(sql`
    SELECT l.created_at AS "createdAt", l.old_cost AS "oldCost", l.new_cost AS "newCost", l.user_name AS "userName",
      l.bling_status AS "blingStatus", p.name
    FROM fin_cost_log l JOIN fin_products p ON p.id = l.product_id
    WHERE l.account_id = ${auth.accountId} ORDER BY l.created_at DESC LIMIT 30`);
  return NextResponse.json({
    configured: blingConfigured(),
    connection: conn ? { company: conn.company_name, by: conn.connected_by, updatedAt: conn.updated_at } : null,
    products: rows.rows,
    sold,
    log: log.rows,
  });
}
