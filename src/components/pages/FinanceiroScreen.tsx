"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, Link2, Pencil, RefreshCw, RotateCcw } from "lucide-react";
import { Page, PageHeader, Button, Modal, ErrorNote, EmptyState, Card, Badge } from "@/components/ui";
import { FinanceDashboard, PRESETS, range, type Preset } from "./FinanceDashboard";
import { FinanceExpenses } from "./FinanceExpenses";

interface Product {
  id: string;
  blingId: string;
  name: string;
  sku: string | null;
  price: number;
  blingCost: number;
  cost: number;
  costSource: "BLING" | "MANUAL";
  cardFee: number;
  costUpdatedBy: string | null;
  costUpdatedAt: string | null;
  syncedAt: string;
}
interface LogRow {
  createdAt: string;
  oldCost: number | null;
  newCost: number;
  userName: string | null;
  blingStatus: string | null;
  name: string;
}
interface Data {
  configured: boolean;
  connection: { company: string | null; by: string | null; updatedAt: string } | null;
  products: Product[];
  log: LogRow[];
  sold: Record<string, { qty: number; revenue: number }> | null;
}

const moneyMask = (raw: string) => {
  const n = parseInt(raw.replace(/\D/g, "").slice(0, 11) || "0", 10) / 100;
  return n ? n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "";
};
const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dt = (s: string | null) => (s ? new Date(s).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "");

type Filter = "todos" | "problemas" | "manual";

function issue(p: Product): string | null {
  if (!p.cost) return "Sem custo";
  if (!p.price) return "Sem preço de venda";
  if (p.cost >= p.price) return "Custo maior que a venda";
  return null;
}

export function FinanceiroScreen() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [filter, setFilter] = useState<Filter>("todos");
  const [q, setQ] = useState("");
  const [edit, setEdit] = useState<Product | null>(null);
  const [value, setValue] = useState("");
  const [push, setPush] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feeEdit, setFeeEdit] = useState<Product | null>(null);
  const [feeValue, setFeeValue] = useState("");
  const [view, setView] = useState<"dashboard" | "custos" | "despesas">("dashboard");
  const [period, setPeriod] = useState<Preset | "todos">("todos");
  const [pRange, setPRange] = useState<[string, string] | null>(null);
  const [pCustom, setPCustom] = useState<[string, string]>(range("mes"));

  const load = useCallback(async () => {
    const qs = pRange ? `?from=${pRange[0]}&to=${pRange[1]}` : "";
    const res = await fetch(`/api/financeiro/products${qs}`);
    const d = await res.json();
    if (!res.ok) return setError(d.error || "Erro ao carregar");
    setData(d);
  }, [pRange]);

  useEffect(() => {
    load();
    const msg = new URLSearchParams(window.location.search).get("bling");
    if (msg) {
      if (msg === "ok") setNotice("Bling conectado! Clique em \"Puxar custos do Bling\".");
      else setError(msg);
      window.history.replaceState(null, "", "/financeiro");
    }
  }, [load]);

  const sync = async () => {
    setSyncing(true);
    setError(null);
    const res = await fetch("/api/financeiro/sync", { method: "POST" });
    const d = await res.json();
    setSyncing(false);
    if (!res.ok) return setError(d.error || "Erro ao sincronizar");
    setNotice(`${d.total} produtos atualizados do Bling.`);
    load();
  };

  const save = async (reset = false) => {
    if (!edit) return;
    setSaving(true);
    setError(null);
    const cost = Number(value.replace(/\./g, "").replace(",", "."));
    const res = await fetch(`/api/financeiro/products/${edit.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(reset ? { reset: true } : { cost, pushToBling: push }),
    });
    const d = await res.json();
    setSaving(false);
    if (!res.ok) return setError(d.error || "Erro ao salvar");
    setNotice(`Custo de "${edit.name}" salvo.${d.blingStatus ? " " + d.blingStatus + "." : ""}`);
    setEdit(null);
    load();
  };

  const saveFee = async () => {
    if (!feeEdit) return;
    setSaving(true);
    setError(null);
    const res = await fetch(`/api/financeiro/products/${feeEdit.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ cardFee: Number((feeValue || "0").replace(/\./g, "").replace(",", ".")) }),
    });
    const d = await res.json();
    setSaving(false);
    if (!res.ok) return setError(d.error || "Erro ao salvar");
    setNotice(`Desconto do cartão de "${feeEdit.name}" salvo.`);
    setFeeEdit(null);
    load();
  };

  const list = useMemo(() => {
    const all = data?.products || [];
    return all.filter((p) => {
      if (data?.sold && !data.sold[p.id]) return false;
      if (q && !`${p.name} ${p.sku || ""}`.toLowerCase().includes(q.toLowerCase())) return false;
      if (filter === "problemas") return Boolean(issue(p));
      if (filter === "manual") return p.costSource === "MANUAL";
      return true;
    });
  }, [data, filter, q]);

  const pickPeriod = (k: Preset | "todos") => {
    setPeriod(k);
    if (k === "todos") setPRange(null);
    else if (k !== "custom") setPRange(range(k));
  };

  const problems = (data?.products || []).filter((p) => issue(p)).length;
  const manual = (data?.products || []).filter((p) => p.costSource === "MANUAL").length;

  if (!data) return <Page><PageHeader title="Financeiro" /><ErrorNote message={error} /></Page>;

  return (
    <Page>
      <PageHeader
        title="Financeiro"
        description="Custos dos produtos vindos do Bling. Só administradores veem e editam."
        actions={
          data.connection ? (
            <Button onClick={sync} disabled={syncing}>
              <RefreshCw size={16} className={syncing ? "animate-spin" : ""} /> {syncing ? "Puxando..." : "Puxar custos do Bling"}
            </Button>
          ) : null
        }
      />
      <ErrorNote message={error} />
      {notice && <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</div>}

      <Card className="mb-5 flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="flex items-center gap-3">
          <Link2 className={data.connection ? "text-emerald-600" : "text-slate-400"} />
          <div>
            <p className="font-semibold text-slate-800">
              {data.connection ? `Bling conectado${data.connection.company ? ` · ${data.connection.company}` : ""}` : "Bling não conectado"}
            </p>
            <p className="text-sm text-slate-500">
              {data.connection
                ? `Por ${data.connection.by || "—"} em ${dt(data.connection.updatedAt)}`
                : data.configured
                  ? "Conecte a conta do Bling para puxar produtos e custos."
                  : "Falta configurar BLING_CLIENT_ID e BLING_CLIENT_SECRET no Railway."}
            </p>
          </div>
        </div>
        {data.configured && (
          <a href="/api/bling/connect">
            <Button variant={data.connection ? "secondary" : "primary"}>{data.connection ? "Reconectar" : "Conectar Bling"}</Button>
          </a>
        )}
      </Card>

      <div className="mb-5 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-900">
        <b>Regra de vendas:</b> toda venda deve ser lançada primeiro como <b>Pedido de Venda</b> no Bling e a nota gerada a partir do
        pedido (botão &quot;Gerar NF-e&quot;). Assim a venda é contada uma vez só e o lucro sai certo.
      </div>

      <div className="mb-5 flex gap-1 rounded-xl bg-slate-100 p-1 w-fit">
        {(
          [
            ["dashboard", "Dashboard de lucro"],
            ["custos", `Custos dos produtos${problems ? ` (${problems} com problema)` : ""}`],
            ["despesas", "Outros custos"],
          ] as const
        ).map(([k, l]) => (
          <button
            key={k}
            onClick={() => setView(k)}
            className={`rounded-lg px-4 py-2 text-sm font-medium ${view === k ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700"}`}
          >
            {l}
          </button>
        ))}
      </div>

      {view === "dashboard" ? (
        <FinanceDashboard connected={Boolean(data.connection)} />
      ) : view === "despesas" ? (
        <FinanceExpenses />

      ) : data.products.length === 0 ? (
        <EmptyState title="Nenhum produto ainda" text={data.connection ? "Clique em \"Puxar custos do Bling\"." : "Conecte o Bling primeiro."} />
      ) : (
        <>
          <Card className="mb-3 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="mr-1 text-xs font-semibold uppercase text-slate-400">Vendidos no período</span>
              {([["todos", "Todos os produtos"], ...PRESETS] as [Preset | "todos", string][]).map(([k, l]) => (
                <button
                  key={k}
                  onClick={() => pickPeriod(k)}
                  className={`rounded-full px-3 py-1 text-sm ${period === k ? "bg-slate-900 text-white" : "bg-slate-50 text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100"}`}
                >
                  {l}
                </button>
              ))}
            </div>
            {period === "custom" && (
              <div className="mt-3 flex flex-wrap items-end gap-3 border-t border-slate-100 pt-3">
                <label className="text-xs font-medium text-slate-500">
                  De
                  <input type="date" value={pCustom[0]} onChange={(e) => setPCustom([e.target.value, pCustom[1]])} className="mt-1 block rounded-lg border border-slate-200 px-3 py-1.5 text-sm text-slate-800" />
                </label>
                <label className="text-xs font-medium text-slate-500">
                  Até
                  <input type="date" value={pCustom[1]} onChange={(e) => setPCustom([pCustom[0], e.target.value])} className="mt-1 block rounded-lg border border-slate-200 px-3 py-1.5 text-sm text-slate-800" />
                </label>
                <Button onClick={() => pCustom[0] && pCustom[1] && pCustom[0] <= pCustom[1] && setPRange(pCustom)}>Aplicar</Button>
              </div>
            )}
            {pRange && (
              <p className="mt-2 text-xs text-slate-400">
                Mostrando só os produtos vendidos de {pRange[0].split("-").reverse().join("/")} até {pRange[1].split("-").reverse().join("/")} (vendas
                buscadas no Dashboard de lucro).
              </p>
            )}
          </Card>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            {(
              [
                ["todos", `Todos (${data.products.length})`],
                ["problemas", `Com problema (${problems})`],
                ["manual", `Corrigidos no SDR (${manual})`],
              ] as [Filter, string][]
            ).map(([k, l]) => (
              <button
                key={k}
                onClick={() => setFilter(k)}
                className={`rounded-full px-3 py-1.5 text-sm ${filter === k ? "bg-slate-900 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200"}`}
              >
                {l}
              </button>
            ))}
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Buscar produto"
              className="ml-auto w-56 rounded-lg border border-slate-200 px-3 py-1.5 text-sm"
            />
          </div>
          <Card className="overflow-x-auto p-0">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Produto</th>
                  {data.sold && <th className="px-4 py-3 text-right">Vendidos</th>}
                  <th className="px-4 py-3 text-right">Venda</th>
                  <th className="px-4 py-3 text-right">Custo</th>
                  <th className="px-4 py-3 text-right">Desconto cartão</th>
                  <th className="px-4 py-3 text-right">Lucro</th>
                  <th className="px-4 py-3 text-right">Margem</th>
                  <th className="px-4 py-3"></th>
                </tr>
              </thead>
              <tbody>
                {list.map((p) => {
                  const prob = issue(p);
                  const profit = p.price - p.cost - (p.cardFee || 0);
                  return (
                    <tr key={p.id} className="border-t border-slate-100">
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-800">{p.name}</p>
                        <div className="mt-1 flex flex-wrap gap-1.5">
                          {p.sku && <span className="text-xs text-slate-400">{p.sku}</span>}
                          {prob && (
                            <Badge tone="amber">
                              <AlertTriangle size={12} className="mr-1 inline" />
                              {prob}
                            </Badge>
                          )}
                          {p.costSource === "MANUAL" && (
                            <Badge tone="blue">
                              Corrigido por {p.costUpdatedBy} · Bling: {brl(p.blingCost)}
                            </Badge>
                          )}
                        </div>
                      </td>
                      {data.sold && (
                        <td className="px-4 py-3 text-right">
                          <b>{(data.sold[p.id]?.qty || 0).toLocaleString("pt-BR")}</b>
                          <span className="block text-xs text-slate-400">{brl(data.sold[p.id]?.revenue || 0)}</span>
                        </td>
                      )}
                      <td className="px-4 py-3 text-right">{p.price ? brl(p.price) : "—"}</td>
                      <td className="px-4 py-3 text-right font-medium">{p.cost ? brl(p.cost) : "—"}</td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        {p.cardFee ? brl(p.cardFee) : "—"}{" "}
                        <button
                          title="Editar desconto do cartão (R$)"
                          onClick={() => {
                            setFeeEdit(p);
                            setFeeValue(p.cardFee ? p.cardFee.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "");
                          }}
                          className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                        >
                          <Pencil size={13} />
                        </button>
                      </td>
                      <td className={`px-4 py-3 text-right ${profit < 0 ? "text-red-600" : "text-emerald-700"}`}>
                        {p.price && p.cost ? brl(profit) : "—"}
                      </td>
                      <td className="px-4 py-3 text-right">{p.price && p.cost ? `${((profit / p.price) * 100).toFixed(1)}%` : "—"}</td>
                      <td className="px-4 py-3 text-right">
                        <button
                          onClick={() => {
                            setEdit(p);
                            setValue(p.cost ? String(p.cost).replace(".", ",") : "");
                            setPush(true);
                          }}
                          className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
                          title="Corrigir custo"
                        >
                          <Pencil size={16} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Card>
        </>
      )}

      {view === "custos" && data.log.length > 0 && (
        <div className="mt-6">
          <h2 className="mb-2 font-semibold text-slate-800">Histórico de correções</h2>
          <Card className="divide-y divide-slate-100 p-0 text-sm">
            {data.log.map((l, i) => (
              <div key={i} className="flex flex-wrap justify-between gap-2 px-4 py-2.5">
                <span>
                  <b>{l.name}</b>: {l.oldCost != null ? brl(l.oldCost) : "—"} → {brl(l.newCost)}
                  {l.blingStatus && <span className="text-slate-500"> · {l.blingStatus}</span>}
                </span>
                <span className="text-slate-400">
                  {l.userName} · {dt(l.createdAt)}
                </span>
              </div>
            ))}
          </Card>
        </div>
      )}

      {feeEdit && (
        <Modal open title={`Desconto do cartão · ${feeEdit.name}`} onClose={() => setFeeEdit(null)}>
          <div className="space-y-4">
            <p className="text-sm text-slate-500">
              Quanto a maquininha desconta, em reais, a cada unidade vendida. Preço de venda: <b>{feeEdit.price ? brl(feeEdit.price) : "—"}</b>
            </p>
            <label className="block text-sm font-medium text-slate-700">
              Desconto do cartão (R$)
              <div className="mt-1 flex items-center rounded-lg border border-slate-200 px-3 focus-within:ring-2 focus-within:ring-slate-300">
                <span className="mr-2 text-slate-400">R$</span>
                <input autoFocus inputMode="numeric" value={feeValue} onChange={(e) => setFeeValue(moneyMask(e.target.value))} className="w-full py-2 outline-none" placeholder="0,00" />
              </div>
            </label>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setFeeEdit(null)}>Cancelar</Button>
              <Button onClick={saveFee} disabled={saving}>{saving ? "Salvando..." : "Salvar"}</Button>
            </div>
          </div>
        </Modal>
      )}

      {edit && (
        <Modal open title={`Corrigir custo · ${edit.name}`} onClose={() => setEdit(null)}>
          <div className="space-y-4">
            <p className="text-sm text-slate-500">
              Custo no Bling: <b>{brl(edit.blingCost)}</b> · Preço de venda: <b>{edit.price ? brl(edit.price) : "—"}</b>
            </p>
            <label className="block text-sm font-medium text-slate-700">
              Custo correto (R$)
              <input
                autoFocus
                value={value}
                onChange={(e) => setValue(e.target.value.replace(/[^\d.,]/g, ""))}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2"
                placeholder="0,00"
              />
            </label>
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={push} onChange={(e) => setPush(e.target.checked)} />
              Atualizar também no Bling
            </label>
            <div className="flex flex-wrap justify-between gap-2">
              {edit.costSource === "MANUAL" ? (
                <Button variant="ghost" onClick={() => save(true)} disabled={saving}>
                  <RotateCcw size={15} /> Voltar ao custo do Bling
                </Button>
              ) : (
                <span />
              )}
              <div className="flex gap-2">
                <Button variant="secondary" onClick={() => setEdit(null)}>
                  Cancelar
                </Button>
                <Button onClick={() => save(false)} disabled={saving || !value}>
                  {saving ? "Salvando..." : "Salvar"}
                </Button>
              </div>
            </div>
          </div>
        </Modal>
      )}
    </Page>
  );
}
