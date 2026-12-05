export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/db/client";
import { blingConfigured, getConnection } from "@/lib/bling/client";
import { requireFinanceAdmin } from "@/lib/bling/auth";

export async function GET() {
  const auth = await requireFinanceAdmin();
  if (auth.error) return auth.error;
  const conn = await getConnection(auth.accountId);
  const rows = await db.execute(sql`
    SELECT id, bling_id::text AS "blingId", name, sku, price, bling_cost AS "blingCost", cost, cost_source AS "costSource",
      cost_updated_by AS "costUpdatedBy", cost_updated_at AS "costUpdatedAt", synced_at AS "syncedAt"
    FROM fin_products WHERE account_id = ${auth.accountId} AND active ORDER BY name`);
  const log = await db.execute(sql`
    SELECT l.created_at AS "createdAt", l.old_cost AS "oldCost", l.new_cost AS "newCost", l.user_name AS "userName",
      l.bling_status AS "blingStatus", p.name
    FROM fin_cost_log l JOIN fin_products p ON p.id = l.product_id
    WHERE l.account_id = ${auth.accountId} ORDER BY l.created_at DESC LIMIT 30`);
  return NextResponse.json({
    configured: blingConfigured(),
    connection: conn ? { company: conn.company_name, by: conn.connected_by, updatedAt: conn.updated_at } : null,
    products: rows.rows,
    log: log.rows,
  });
}
