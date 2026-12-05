"use client";

import { useCallback, useEffect, useState } from "react";
import { Copy, CreditCard, Pencil, Plus, Trash2 } from "lucide-react";
import { Button, Card, Badge, Modal, ErrorNote } from "@/components/ui";
import { MACHINE_COLORS, MAX_INSTALLMENTS, type CardMachine } from "@/lib/simulador/common";

interface Draft {
  id?: string;
  name: string;
  color: string;
  debitRate: string;
  rates: string[];
}

const toStr = (n: number | null | undefined) => (n == null ? "" : String(n).replace(".", ","));
const pct = (n: number | null | undefined) => (n == null ? "—" : `${String(n).replace(".", ",")}%`);
const draftFrom = (m: CardMachine, copy = false): Draft => ({
  id: copy ? undefined : m.id,
  name: copy ? `${m.name} (minha)` : m.name,
  color: m.color,
  debitRate: toStr(m.debitRate),
  rates: Array.from({ length: MAX_INSTALLMENTS }, (_, i) => toStr(m.rates[i])),
});
const emptyDraft = (): Draft => ({ name: "", color: MACHINE_COLORS[1], debitRate: "", rates: Array(MAX_INSTALLMENTS).fill("") });

/** Taxas das maquininhas usadas no cálculo do lucro (mesma tabela do Simulador de cartão) */
export function FinanceCardFees() {
  const [machines, setMachines] = useState<CardMachine[] | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch("/api/simulador");
    const d = await res.json();
    if (!res.ok) return setError(d.error || "Erro ao carregar as maquininhas");
    setMachines(d.machines);
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const save = async () => {
    if (!draft) return;
    setSaving(true);
    setError(null);
    const res = await fetch(draft.id ? `/api/simulador/${draft.id}` : "/api/simulador", {
      method: draft.id ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: draft.name, color: draft.color, debitRate: draft.debitRate, rates: draft.rates }),
    });
    const d = await res.json();
    setSaving(false);
    if (!res.ok) return setError(d.error || "Erro ao salvar");
    setDraft(null);
    load();
  };

  const remove = async (m: CardMachine) => {
    if (!window.confirm(`Excluir a maquininha "${m.name}"?`)) return;
    await fetch(`/api/simulador/${m.id}`, { method: "DELETE" });
    load();
  };

  const used = machines?.[0];

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-500">
          A taxa de cada venda no cartão é calculada pela maquininha <b>{used?.name || "—"}</b> (a primeira da lista). Você também pode corrigir a taxa
          venda a venda no Dashboard → Vendas.
        </p>
        <Button onClick={() => setDraft(emptyDraft())}>
          <Plus size={15} /> Nova maquininha
        </Button>
      </div>
      <ErrorNote message={error} />
      <div className="grid gap-4 xl:grid-cols-2">
        {machines?.map((m, idx) => (
          <Card key={m.id} className="p-5">
            <div className="mb-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="flex h-9 w-9 items-center justify-center rounded-lg text-white" style={{ background: m.color }}>
                  <CreditCard size={18} />
                </span>
                <div>
                  <p className="font-semibold text-slate-800">
                    {m.name} {idx === 0 && <Badge tone="green">usada no lucro</Badge>}
                  </p>
                  <p className="text-xs text-slate-400">{m.own ? "Sua tabela" : `Tabela de ${m.ownerName} (padrão)`}</p>
                </div>
              </div>
              <div className="flex gap-1">
                {m.own ? (
                  <>
                    <button title="Editar taxas" onClick={() => setDraft(draftFrom(m))} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100">
                      <Pencil size={16} />
                    </button>
                    <button title="Excluir" onClick={() => remove(m)} className="rounded-lg p-2 text-red-500 hover:bg-red-50">
                      <Trash2 size={16} />
                    </button>
                  </>
                ) : (
                  <Button variant="secondary" onClick={() => setDraft(draftFrom(m, true))}>
                    <Copy size={14} /> Editar (criar minha)
                  </Button>
                )}
              </div>
            </div>
            <div className="grid grid-cols-4 gap-1.5 text-xs sm:grid-cols-6">
              <div className="rounded-lg bg-slate-50 px-2 py-1.5">
                <p className="text-slate-400">Débito</p>
                <p className="font-semibold text-slate-700">{pct(m.debitRate)}</p>
              </div>
              {m.rates.map((r, i) =>
                r == null ? null : (
                  <div key={i} className="rounded-lg bg-slate-50 px-2 py-1.5">
                    <p className="text-slate-400">{i === 0 ? "1x" : `${i + 1}x`}</p>
                    <p className="font-semibold text-slate-700">{pct(r)}</p>
                  </div>
                )
              )}
            </div>
          </Card>
        ))}
      </div>

      {draft && (
        <Modal open wide title={draft.id ? `Editar taxas · ${draft.name}` : "Nova maquininha"} onClose={() => setDraft(null)}>
          <div className="space-y-4">
            <div className="grid grid-cols-[1fr_auto] gap-3">
              <label className="text-sm font-medium text-slate-700">
                Nome
                <input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2" placeholder="Ex.: Cielo, Stone, InfinitePay" />
              </label>
              <label className="text-sm font-medium text-slate-700">
                Débito (%)
                <input value={draft.debitRate} onChange={(e) => setDraft({ ...draft, debitRate: e.target.value.replace(/[^\d.,]/g, "") })} className="mt-1 w-28 rounded-lg border border-slate-200 px-3 py-2" />
              </label>
            </div>
            <div>
              <p className="mb-2 text-sm font-medium text-slate-700">Crédito (%) por número de parcelas</p>
              <div className="grid grid-cols-4 gap-2 sm:grid-cols-7">
                {draft.rates.map((r, i) => (
                  <label key={i} className="text-xs text-slate-500">
                    {i === 0 ? "1x" : `${i + 1}x`}
                    <input
                      value={r}
                      onChange={(e) => {
                        const rates = [...draft.rates];
                        rates[i] = e.target.value.replace(/[^\d.,]/g, "");
                        setDraft({ ...draft, rates });
                      }}
                      className="mt-0.5 w-full rounded-lg border border-slate-200 px-2 py-1.5 text-sm text-slate-800"
                    />
                  </label>
                ))}
              </div>
              <p className="mt-2 text-xs text-slate-400">Deixe vazio as parcelas que a maquininha não faz.</p>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setDraft(null)}>Cancelar</Button>
              <Button onClick={save} disabled={saving}>{saving ? "Salvando..." : "Salvar"}</Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
