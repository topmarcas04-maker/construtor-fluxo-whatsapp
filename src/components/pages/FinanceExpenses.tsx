"use client";

import { useCallback, useEffect, useState } from "react";
import { CalendarDays, Pencil, Plus, Repeat, Trash2 } from "lucide-react";
import { Button, Card, Badge, Modal, ErrorNote } from "@/components/ui";
import { EXPENSE_CATEGORIES } from "@/lib/bling/expense-categories";
import { PRESETS, range, type Preset } from "./FinanceDashboard";

interface Expense {
  id: string;
  date: string;
  category: string;
  description: string | null;
  amount: number;
  value: number;
  recurring: boolean;
  endDate: string | null;
  createdBy: string | null;
}
interface Draft {
  id?: string;
  date: string;
  category: string;
  description: string;
  amount: string;
  recurring: boolean;
  endDate: string;
}

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const brDate = (s: string) => s.split("-").reverse().join("/");
const today = () => range("hoje")[0];
const empty = (): Draft => ({ date: today(), category: "Combustível", description: "", amount: "", recurring: false, endDate: "" });

export function FinanceExpenses() {
  const [preset, setPreset] = useState<Preset>("mes");
  const [[from, to], setRange] = useState<[string, string]>(range("mes"));
  const [custom, setCustom] = useState<[string, string]>(range("mes"));
  const [data, setData] = useState<{ list: Expense[]; total: number; byCategory: Record<string, number> } | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [quick, setQuick] = useState<Draft>(empty());
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch(`/api/financeiro/expenses?from=${from}&to=${to}`);
    const d = await res.json();
    if (!res.ok) return setError(d.error || "Erro ao carregar");
    setData(d);
  }, [from, to]);
  useEffect(() => {
    load();
  }, [load]);

  const save = async (d: Draft, after: () => void) => {
    setSaving(true);
    setError(null);
    const res = await fetch(d.id ? `/api/financeiro/expenses/${d.id}` : "/api/financeiro/expenses", {
      method: d.id ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...d, endDate: d.endDate || null }),
    });
    const r = await res.json();
    setSaving(false);
    if (!res.ok) return setError(r.error || "Erro ao salvar");
    after();
    load();
  };

  const remove = async (e: Expense) => {
    if (!window.confirm(`Excluir "${e.category}${e.description ? " · " + e.description : ""}" de ${brl(e.amount)}?`)) return;
    await fetch(`/api/financeiro/expenses/${e.id}`, { method: "DELETE" });
    load();
  };

  const choose = (p: Preset) => {
    setPreset(p);
    if (p !== "custom") setRange(range(p));
  };

  const input = "rounded-lg border border-slate-200 px-3 py-2 text-sm";

  return (
    <div>
      {/* Lançamento rápido */}
      <Card className="mb-5 p-4">
        <p className="mb-3 font-semibold text-slate-800">Lançar custo</p>
        <div className="grid gap-2 md:grid-cols-[150px_200px_1fr_140px_auto_auto]">
          <input type="date" value={quick.date} onChange={(e) => setQuick({ ...quick, date: e.target.value })} className={input} />
          <select value={quick.category} onChange={(e) => setQuick({ ...quick, category: e.target.value })} className={input}>
            {EXPENSE_CATEGORIES.map((c) => <option key={c}>{c}</option>)}
          </select>
          <input value={quick.description} onChange={(e) => setQuick({ ...quick, description: e.target.value })} placeholder="Descrição (ex.: gasolina entrega Pradópolis)" className={input} />
          <input value={quick.amount} onChange={(e) => setQuick({ ...quick, amount: e.target.value.replace(/[^\d.,]/g, "") })} placeholder="Valor R$" className={input} />
          <label className="flex items-center gap-2 px-2 text-sm text-slate-600">
            <input type="checkbox" checked={quick.recurring} onChange={(e) => setQuick({ ...quick, recurring: e.target.checked })} /> Todo mês
          </label>
          <Button onClick={() => save(quick, () => setQuick({ ...empty(), category: quick.category, date: quick.date }))} disabled={saving || !quick.amount}>
            <Plus size={15} /> Adicionar
          </Button>
        </div>
        <p className="mt-2 text-xs text-slate-400">&quot;Todo mês&quot; é para custo fixo (aluguel, salário, internet): entra automaticamente em cada mês, proporcional aos dias do período escolhido.</p>
      </Card>

      <ErrorNote message={error} />

      {/* Período */}
      <Card className="mb-4 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <CalendarDays size={18} className="text-slate-400" />
          {PRESETS.map(([k, l]) => (
            <button key={k} onClick={() => choose(k)} className={`rounded-full px-3 py-1 text-sm ${preset === k ? "bg-slate-900 text-white" : "bg-slate-50 text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100"}`}>
              {l}
            </button>
          ))}
          <span className="ml-auto text-sm text-slate-500">
            Total no período: <b className="text-lg text-slate-900">{brl(data?.total || 0)}</b>
          </span>
        </div>
        {preset === "custom" && (
          <div className="mt-3 flex flex-wrap items-end gap-3 border-t border-slate-100 pt-3">
            <input type="date" value={custom[0]} onChange={(e) => setCustom([e.target.value, custom[1]])} className={input} />
            <input type="date" value={custom[1]} onChange={(e) => setCustom([custom[0], e.target.value])} className={input} />
            <Button onClick={() => custom[0] && custom[1] && custom[0] <= custom[1] && setRange(custom)}>Aplicar</Button>
          </div>
        )}
      </Card>

      <Card className="overflow-x-auto p-0">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Data</th>
              <th className="px-4 py-3">Categoria</th>
              <th className="px-4 py-3">Descrição</th>
              <th className="px-4 py-3 text-right">Valor</th>
              <th className="px-4 py-3 text-right">No período</th>
              <th className="px-4 py-3"></th>
            </tr>
          </thead>
          <tbody>
            {data?.list.map((e) => (
              <tr key={e.id} className="border-t border-slate-100">
                <td className="px-4 py-3 whitespace-nowrap">{brDate(e.date)}</td>
                <td className="px-4 py-3 font-medium text-slate-800">
                  {e.category}{" "}
                  {e.recurring && (
                    <Badge tone="purple">
                      <Repeat size={11} className="mr-1" /> mensal{e.endDate ? ` até ${brDate(e.endDate)}` : ""}
                    </Badge>
                  )}
                </td>
                <td className="px-4 py-3 text-slate-600">{e.description || "—"}<span className="block text-xs text-slate-400">{e.createdBy}</span></td>
                <td className="px-4 py-3 text-right">{brl(e.amount)}{e.recurring && <span className="text-xs text-slate-400">/mês</span>}</td>
                <td className="px-4 py-3 text-right font-semibold">{brl(e.value)}</td>
                <td className="px-4 py-3 text-right whitespace-nowrap">
                  <button
                    title="Editar"
                    onClick={() => setDraft({ id: e.id, date: e.date, category: e.category, description: e.description || "", amount: String(e.amount).replace(".", ","), recurring: e.recurring, endDate: e.endDate || "" })}
                    className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
                  >
                    <Pencil size={15} />
                  </button>
                  <button title="Excluir" onClick={() => remove(e)} className="rounded-lg p-2 text-red-500 hover:bg-red-50">
                    <Trash2 size={15} />
                  </button>
                </td>
              </tr>
            ))}
            {data && !data.list.length && (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-slate-400">Nenhum custo neste período.</td>
              </tr>
            )}
          </tbody>
        </table>
      </Card>

      {draft && (
        <Modal open title="Editar custo" onClose={() => setDraft(null)}>
          <div className="grid gap-3">
            <div className="grid grid-cols-2 gap-3">
              <label className="text-sm font-medium text-slate-700">Data<input type="date" value={draft.date} onChange={(e) => setDraft({ ...draft, date: e.target.value })} className={`mt-1 w-full ${input}`} /></label>
              <label className="text-sm font-medium text-slate-700">
                Categoria
                <select value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value })} className={`mt-1 w-full ${input}`}>
                  {[...new Set([...EXPENSE_CATEGORIES, draft.category])].map((c) => <option key={c}>{c}</option>)}
                </select>
              </label>
            </div>
            <label className="text-sm font-medium text-slate-700">Descrição<input value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} className={`mt-1 w-full ${input}`} /></label>
            <label className="text-sm font-medium text-slate-700">Valor (R$)<input value={draft.amount} onChange={(e) => setDraft({ ...draft, amount: e.target.value.replace(/[^\d.,]/g, "") })} className={`mt-1 w-full ${input}`} /></label>
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={draft.recurring} onChange={(e) => setDraft({ ...draft, recurring: e.target.checked })} /> Custo fixo todo mês
            </label>
            {draft.recurring && (
              <label className="text-sm font-medium text-slate-700">
                Termina em (opcional)
                <input type="date" value={draft.endDate} onChange={(e) => setDraft({ ...draft, endDate: e.target.value })} className={`mt-1 w-full ${input}`} />
              </label>
            )}
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setDraft(null)}>Cancelar</Button>
              <Button onClick={() => save(draft, () => setDraft(null))} disabled={saving}>Salvar</Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
