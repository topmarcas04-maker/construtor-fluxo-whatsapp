export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/db/client";
import { requireFinanceAdmin } from "@/lib/bling/auth";
import { expensesInPeriod } from "@/lib/bling/expenses";
import { listMachines } from "@/lib/simulador/server";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const day = 86400000;
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);

interface Row {
  sale_id: string;
  sale_date: string;
  source: string;
  number: string | null;
  customer: string | null;
  has_nf: boolean;
  status: string | null;
  sale_total: number;
  payment_method: string | null;
  payment_type: string | null;
  installments: number;
  fee_amount: number;
  fee_machine_id: string | null;
  fee_manual: boolean;
  payments: { type: string; amount: number; installments: number }[] | null;
  name: string | null;
  qty: number | null;
  total: number | null;
  cost: number | null;
  card_fee: number | null;
  pid: string | null;
  pname: string | null;
}

function summarize(rows: Row[], taxRate: number, expenses: number) {
  const sales = new Map<string, { id: string; date: string; source: string; number: string | null; customer: string | null; hasNf: boolean; status: string | null; revenue: number; cost: number; missing: boolean; payMethod: string | null; payType: string | null; installments: number; fee: number; machineId: string | null; feeManual: boolean; prodFee: number; parts: { type: string; amount: number; installments: number }[] }>();
  const products = new Map<string, { name: string; qty: number; revenue: number; cost: number; fee: number; missing: boolean }>();
  // Desconto/acréscimo no total da nota: distribui proporcionalmente entre os itens
  const itemSum = new Map<string, number>();
  const saleTotal = new Map<string, number>();
  for (const r of rows) {
    saleTotal.set(r.sale_id, Number(r.sale_total));
    if (r.name != null) itemSum.set(r.sale_id, (itemSum.get(r.sale_id) || 0) + Number(r.total || 0));
  }
  const factor = (id: string) => {
    const sum = itemSum.get(id) || 0;
    return sum > 0 ? (saleTotal.get(id) || 0) / sum : 1;
  };
  for (const r of rows) {
    let s = sales.get(r.sale_id);
    if (!s) {
      s = { id: r.sale_id, date: String(r.sale_date).slice(0, 10), source: r.source, number: r.number, customer: r.customer, hasNf: r.has_nf, status: r.status, revenue: Number(r.sale_total), cost: 0, missing: false, payMethod: r.payment_method, payType: r.payment_type, installments: Number(r.installments || 1), fee: Number(r.fee_amount || 0), machineId: r.fee_machine_id, feeManual: Boolean(r.fee_manual), prodFee: 0, parts: Array.isArray(r.payments) ? r.payments : [] };
      sales.set(r.sale_id, s);
    }
    if (r.name == null) continue;
    const qty = Number(r.qty || 0);
    const unitCost = r.pid ? Number(r.cost || 0) : 0;
    const missing = !r.pid || !unitCost;
    s.cost += qty * unitCost;
    s.prodFee += qty * Number(r.card_fee || 0);
    if (missing) s.missing = true;
    const key = r.pid || `x:${r.name}`;
    const p = products.get(key) || { name: r.pname || r.name, qty: 0, revenue: 0, cost: 0, fee: 0, missing: false };
    p.qty += qty;
    p.revenue += Number(r.total || 0) * factor(r.sale_id);
    // taxa do cartão da venda, dividida entre os itens pelo valor
    const sumItems = itemSum.get(r.sale_id) || 0;
    p.fee += sumItems > 0 ? (s.fee * Number(r.total || 0)) / sumItems : 0;
    p.cost += qty * unitCost;
    if (missing) p.missing = true;
    products.set(key, p);
  }
  const list = [...sales.values()];
  const revenue = list.reduce((a, b) => a + b.revenue, 0);
  const cost = list.reduce((a, b) => a + b.cost, 0);
  const tax = (revenue * taxRate) / 100;
  const fees = list.reduce((a, b) => a + b.fee, 0);
  const payments: Record<string, number> = {};
  for (const x of list) {
    if (x.parts.length) for (const pt of x.parts) payments[pt.type] = (payments[pt.type] || 0) + Number(pt.amount);
    else payments[x.payType || "OUTRO"] = (payments[x.payType || "OUTRO"] || 0) + x.revenue;
  }
  return {
    payments,
    list,
    products: [...products.values()].sort((a, b) => b.revenue - a.revenue),
    kpis: {
      revenue,
      cost,
      tax,
      gross: revenue - cost,
      fees,
      expenses,
      net: revenue - cost - tax - fees - expenses,
      margin: revenue ? ((revenue - cost - tax - fees - expenses) / revenue) * 100 : 0,
      count: list.length,
      ticket: list.length ? revenue / list.length : 0,
      withNf: list.filter((s) => s.hasNf).reduce((a, b) => a + b.revenue, 0),
      withoutNf: list.filter((s) => !s.hasNf).reduce((a, b) => a + b.revenue, 0),
      missingCost: list.filter((s) => s.missing).length,
    },
  };
}

async function fetchRows(accountId: string, from: string, to: string) {
  const r = await db.execute(sql`
    SELECT s.id AS sale_id, s.sale_date, s.source, s.number, s.customer, s.has_nf, s.status, s.total AS sale_total,
      s.payment_method, s.payment_type, s.installments, s.fee_amount, s.fee_machine_id, s.fee_manual, s.payments,
      i.name, i.qty, i.total, p.cost, p.card_fee, p.id AS pid, p.name AS pname
    FROM fin_sales s
    LEFT JOIN fin_sale_items i ON i.sale_id = s.id
    LEFT JOIN LATERAL (
      SELECT fp.id, fp.cost, fp.card_fee, fp.name FROM fin_products fp
      WHERE fp.account_id = s.account_id AND (
        fp.bling_id = i.bling_product_id
        OR (coalesce(i.sku, '') <> '' AND fp.sku = i.sku)
        OR upper(trim(fp.name)) = upper(trim(i.name)))
      ORDER BY (fp.bling_id = i.bling_product_id) DESC NULLS LAST LIMIT 1
    ) p ON true
    WHERE s.account_id = ${accountId} AND s.sale_date BETWEEN ${from}::date AND ${to}::date
    ORDER BY s.sale_date DESC`);
  return r.rows as unknown as Row[];
}

export async function GET(req: NextRequest) {
  const auth = await requireFinanceAdmin();
  if (auth.error) return auth.error;
  const from = req.nextUrl.searchParams.get("from") || "";
  const to = req.nextUrl.searchParams.get("to") || "";
  if (!DATE.test(from) || !DATE.test(to) || from > to) return NextResponse.json({ error: "Período inválido" }, { status: 400 });

  const st = await db.execute(sql`SELECT tax_rate FROM fin_settings WHERE account_id = ${auth.accountId}`);
  const taxRate = Number((st.rows[0] as { tax_rate?: number } | undefined)?.tax_rate || 0);

  const span = Date.parse(to) - Date.parse(from) + day;
  const prevTo = iso(Date.parse(from) - day);
  const prevFrom = iso(Date.parse(from) - span);

  const exp = await expensesInPeriod(auth.accountId, from, to);
  const prevExp = await expensesInPeriod(auth.accountId, prevFrom, prevTo);
  const cur = summarize(await fetchRows(auth.accountId, from, to), taxRate, exp.total);
  const prev = summarize(await fetchRows(auth.accountId, prevFrom, prevTo), taxRate, prevExp.total);

  // Série diária (ou mensal se o período for longo)
  const monthly = span / day > 62;
  const series = new Map<string, { label: string; revenue: number; net: number }>();
  for (let t = Date.parse(from); t <= Date.parse(to); t += day) {
    const k = monthly ? iso(t).slice(0, 7) : iso(t);
    if (!series.has(k)) series.set(k, { label: k, revenue: 0, net: 0 });
  }
  for (const s of cur.list) {
    const k = monthly ? s.date.slice(0, 7) : s.date;
    const e = series.get(k);
    if (e) {
      e.revenue += s.revenue;
      e.net += s.revenue - s.cost - (s.revenue * taxRate) / 100 - s.fee;
    }
  }

  const last = await db.execute(sql`SELECT max(synced_at) AS t FROM fin_sales WHERE account_id = ${auth.accountId}`);
  return NextResponse.json({
    taxRate,
    kpis: cur.kpis,
    payments: cur.payments,
    expensesByCategory: exp.byCategory,
    machines: (await listMachines(auth.accountId)).map((m) => ({ id: m.id, name: m.name })),
    prev: prev.kpis,
    series: [...series.values()],
    monthly,
    products: cur.products,
    sales: cur.list.map((s) => ({ ...s, tax: (s.revenue * taxRate) / 100 })),
    lastSync: (last.rows[0] as { t?: string } | undefined)?.t || null,
  });
}
