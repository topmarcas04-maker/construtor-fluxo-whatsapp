import { sql } from "drizzle-orm";
import { db } from "@/db/client";

export { EXPENSE_CATEGORIES } from "./expense-categories";

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export function expenseValues(b: Record<string, unknown>) {
  const date = String(b.date || "");
  const category = String(b.category || "").trim().slice(0, 40);
  const amount = Number(String(b.amount ?? "").replace(/\./g, "").replace(",", "."));
  const recurring = Boolean(b.recurring);
  const endDate = b.endDate ? String(b.endDate) : null;
  if (!DATE.test(date)) return { error: "Data inválida" } as const;
  if (!category) return { error: "Escolha a categoria" } as const;
  if (!Number.isFinite(amount) || amount <= 0 || amount > 100_000_000) return { error: "Valor inválido" } as const;
  if (endDate && (!DATE.test(endDate) || endDate < date)) return { error: "Data final inválida" } as const;
  return { date, category, description: String(b.description || "").trim().slice(0, 200) || null, amount, recurring, endDate: recurring ? endDate : null };
}

const day = 86400000;
const t = (s: string) => Date.parse(s + "T00:00:00Z");

/**
 * Custos do período. Custo único entra pela data. Custo mensal (recorrente) entra proporcional
 * aos dias do período em cada mês em que estava ativo.
 */
export async function expensesInPeriod(accountId: string, from: string, to: string) {
  const r = await db.execute(sql`
    SELECT id, expense_date::text AS date, category, description, amount, recurring, end_date::text AS "endDate", created_by AS "createdBy"
    FROM fin_expenses WHERE account_id = ${accountId}
      AND ((NOT recurring AND expense_date BETWEEN ${from}::date AND ${to}::date)
        OR (recurring AND expense_date <= ${to}::date AND (end_date IS NULL OR end_date >= ${from}::date)))
    ORDER BY expense_date DESC`);
  const rows = r.rows as { id: string; date: string; category: string; description: string | null; amount: number; recurring: boolean; endDate: string | null; createdBy: string | null }[];
  const list = rows.map((e) => {
    let value = Number(e.amount);
    if (e.recurring) {
      const start = Math.max(t(from), t(e.date));
      const end = Math.min(t(to), e.endDate ? t(e.endDate) : Infinity);
      value = 0;
      for (let d = start; d <= end; d += day) {
        const dt = new Date(d);
        const dim = new Date(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 0)).getUTCDate();
        value += Number(e.amount) / dim;
      }
      value = Math.round(value * 100) / 100;
    }
    return { ...e, amount: Number(e.amount), value };
  });
  const byCategory: Record<string, number> = {};
  for (const e of list) byCategory[e.category] = (byCategory[e.category] || 0) + e.value;
  return { list, total: list.reduce((a, b) => a + b.value, 0), byCategory };
}
