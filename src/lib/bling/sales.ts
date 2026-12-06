/**
 * Vendas do Bling para o Financeiro.
 * Fonte: Pedidos de Venda (regra da empresa) + NF-e de saída emitidas sem pedido.
 * Nota gerada a partir de um pedido é contada uma vez só (pelo pedido).
 */
import { sql } from "drizzle-orm";
import { db } from "@/db/client";
import { blingFetch } from "./client";
import { mainPart, partsFee, payTypeOf, type PayPart, type PayType } from "./fees";
import { listMachines } from "@/lib/simulador/server";
import type { CardMachine } from "@/lib/simulador/common";

interface Payment {
  method: string | null;
  type: PayType;
  installments: number;
  parts: PayPart[];
}

const formCache = new Map<string, { name: string; tipo: number | null }>();
async function formOf(accountId: string, fid: number) {
  if (!fid) return { name: "", tipo: null as number | null };
  const key = `${accountId}:${fid}`;
  if (!formCache.has(key)) {
    try {
      await sleep(340);
      const d = (await blingFetch(accountId, `/formas-pagamentos/${fid}`))?.data;
      formCache.set(key, { name: String(d?.descricao || ""), tipo: d?.tipoPagamento != null ? Number(d.tipoPagamento) : null });
    } catch {
      formCache.set(key, { name: "", tipo: null });
    }
  }
  return formCache.get(key)!;
}

/** Lê as parcelas do Bling. Formas diferentes (ex.: Pix + cartão) viram partes separadas. */
async function paymentOf(accountId: string, parcelas: Record<string, unknown>[] | undefined, total: number): Promise<Payment> {
  const list = parcelas || [];
  if (!list.length) return { method: null, type: "OUTRO", installments: 1, parts: [] };
  const groups = new Map<number, { amount: number; count: number; obs: string }>();
  for (const p of list) {
    const fid = Number((p.formaPagamento as { id?: number })?.id || 0);
    const g = groups.get(fid) || { amount: 0, count: 0, obs: "" };
    g.amount += Number(p.valor || 0);
    g.count += 1;
    g.obs += " " + String(p.observacoes || "");
    groups.set(fid, g);
  }
  const parts: PayPart[] = [];
  const names: string[] = [];
  for (const [fid, g] of groups) {
    const form = await formOf(accountId, fid);
    if (form.name) names.push(form.name);
    const type = payTypeOf(form.tipo, `${form.name} ${g.obs}`);
    const m = g.obs.match(/(\d{1,2})\s*x/i);
    const installments = type === "CREDITO" ? (g.count > 1 ? g.count : m ? Number(m[1]) : 1) : 1;
    parts.push({ type, amount: Math.round(g.amount * 100) / 100, installments });
  }
  // Ajusta para o total da venda quando há uma forma só
  if (parts.length === 1 && total > 0) parts[0].amount = total;
  const main = mainPart(parts)!;
  return { method: names.join(" + ") || null, type: main.type, installments: main.installments, parts };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface Item {
  productId: number | null;
  sku: string | null;
  name: string;
  qty: number;
  total: number;
}

async function saveSale(
  accountId: string,
  s: { source: "PEDIDO" | "NFE"; blingId: number; number: string; date: string; customer: string | null; total: number; hasNf: boolean; nfId: number | null; status: string },
  items: Item[],
  pay: Payment,
  machine: CardMachine | null
) {
  const fee = partsFee(pay.parts.length ? pay.parts : [{ type: pay.type, amount: s.total, installments: pay.installments }], machine);
  const r = await db.execute(sql`
    INSERT INTO fin_sales (account_id, source, bling_id, number, sale_date, customer, total, has_nf, nf_id, status, synced_at,
      payment_method, payment_type, installments, fee_machine_id, fee_amount, payments)
    VALUES (${accountId}, ${s.source}, ${s.blingId}, ${s.number}, ${s.date}, ${s.customer}, ${s.total}, ${s.hasNf}, ${s.nfId}, ${s.status}, now(),
      ${pay.method}, ${pay.type}, ${pay.installments}, ${machine?.id ?? null}, ${fee}, ${JSON.stringify(pay.parts)}::jsonb)
    ON CONFLICT (account_id, source, bling_id) DO UPDATE SET number = EXCLUDED.number, sale_date = EXCLUDED.sale_date,
      customer = EXCLUDED.customer, total = EXCLUDED.total, has_nf = EXCLUDED.has_nf, nf_id = EXCLUDED.nf_id,
      status = EXCLUDED.status, synced_at = now(),
      payment_method = CASE WHEN fin_sales.fee_manual THEN fin_sales.payment_method ELSE EXCLUDED.payment_method END,
      payment_type = CASE WHEN fin_sales.fee_manual THEN fin_sales.payment_type ELSE EXCLUDED.payment_type END,
      installments = CASE WHEN fin_sales.fee_manual THEN fin_sales.installments ELSE EXCLUDED.installments END,
      fee_machine_id = CASE WHEN fin_sales.fee_manual THEN fin_sales.fee_machine_id ELSE EXCLUDED.fee_machine_id END,
      fee_amount = CASE WHEN fin_sales.fee_manual THEN fin_sales.fee_amount ELSE EXCLUDED.fee_amount END,
      payments = CASE WHEN fin_sales.fee_manual THEN fin_sales.payments ELSE EXCLUDED.payments END
    RETURNING id`);
  const id = (r.rows[0] as { id: string }).id;
  await db.execute(sql`DELETE FROM fin_sale_items WHERE sale_id = ${id}`);
  for (const it of items) {
    await db.execute(sql`INSERT INTO fin_sale_items (sale_id, bling_product_id, sku, name, qty, total)
      VALUES (${id}, ${it.productId}, ${it.sku}, ${it.name}, ${it.qty}, ${it.total})`);
  }
}

async function listAll(accountId: string, base: string) {
  const out: Record<string, unknown>[] = [];
  for (let page = 1; page < 50; page++) {
    const d = await blingFetch(accountId, `${base}&pagina=${page}&limite=100`);
    const list = (d?.data || []) as Record<string, unknown>[];
    out.push(...list);
    if (list.length < 100) break;
    await sleep(350);
  }
  return out;
}

/** Busca no Bling os pedidos e notas do período e grava. Retorna quantas vendas foram gravadas. */
export async function syncSales(accountId: string, from: string, to: string) {
  let count = 0;
  const linkedNf = new Set<number>();
  const machine = (await listMachines(accountId))[0] || null;

  // 1) Pedidos de venda (cancelados ficam de fora)
  const orders = await listAll(accountId, `/pedidos/vendas?dataInicial=${from}&dataFinal=${to}`);
  const seenOrders: number[] = [];
  for (const o of orders) {
    const sit = o.situacao as { valor?: number } | undefined;
    const oid = Number(o.id);
    if (sit?.valor === 2) {
      await db.execute(sql`DELETE FROM fin_sales WHERE account_id = ${accountId} AND source = 'PEDIDO' AND bling_id = ${oid}`);
      continue;
    }
    await sleep(340);
    const full = (await blingFetch(accountId, `/pedidos/vendas/${oid}`))?.data;
    if (!full) continue;
    const nfId = Number(full.notaFiscal?.id || 0) || null;
    if (nfId) linkedNf.add(nfId);
    const items: Item[] = (full.itens || []).map((i: Record<string, unknown>) => {
      const qty = Number(i.quantidade || 1);
      const unit = Number(i.valor || 0);
      return {
        productId: Number((i.produto as { id?: number })?.id || 0) || null,
        sku: (i.codigo as string) || null,
        name: String(i.descricao || "Item"),
        qty,
        total: qty * unit - Number(i.desconto || 0),
      };
    });
    await saveSale(
      accountId,
      {
        source: "PEDIDO",
        blingId: oid,
        number: String(full.numero ?? ""),
        date: String(full.data).slice(0, 10),
        customer: full.contato?.nome ?? null,
        total: Number(full.total || 0),
        hasNf: Boolean(nfId),
        nfId,
        status: sit?.valor === 1 ? "Atendido" : "Em aberto",
      },
      items,
      await paymentOf(accountId, full.parcelas, Number(full.total || 0)),
      machine
    );
    seenOrders.push(oid);
    count++;
  }

  // Notas já ligadas a pedidos gravados antes também contam como "ligadas"
  const prev = await db.execute(sql`SELECT nf_id FROM fin_sales WHERE account_id = ${accountId} AND source = 'PEDIDO' AND nf_id IS NOT NULL`);
  for (const r of prev.rows as { nf_id: string }[]) linkedNf.add(Number(r.nf_id));

  // 2) NF-e de saída sem pedido (autorizadas)
  const nfes = await listAll(accountId, `/nfe?tipo=1&dataEmissaoInicial=${from}%2000:00:00&dataEmissaoFinal=${to}%2023:59:59`);
  for (const n of nfes) {
    const nid = Number(n.id);
    const sit = Number(n.situacao);
    if (linkedNf.has(nid) || ![5, 6, 7].includes(sit)) {
      await db.execute(sql`DELETE FROM fin_sales WHERE account_id = ${accountId} AND source = 'NFE' AND bling_id = ${nid}`);
      continue;
    }
    await sleep(340);
    const full = (await blingFetch(accountId, `/nfe/${nid}`))?.data;
    if (!full) continue;
    const items: Item[] = (full.itens || []).map((i: Record<string, unknown>) => ({
      productId: null,
      sku: (i.codigo as string) || null,
      name: String(i.descricao || "Item"),
      qty: Number(i.quantidade || 1),
      total: Number(i.valorTotal ?? Number(i.valor || 0) * Number(i.quantidade || 1)),
    }));
    const itemsTotal = items.reduce((a, b) => a + b.total, 0);
    await saveSale(
      accountId,
      {
        source: "NFE",
        blingId: nid,
        number: String(full.numero ?? ""),
        date: String(full.dataEmissao).slice(0, 10),
        customer: full.contato?.nome ?? null,
        total: Number(full.valorNota ?? itemsTotal),
        hasNf: true,
        nfId: nid,
        status: "NF sem pedido",
      },
      items,
      await paymentOf(accountId, full.parcelas, Number(full.valorNota ?? itemsTotal)),
      machine
    );
    count++;
  }
  return count;
}
