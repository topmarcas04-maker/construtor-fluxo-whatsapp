"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, ArrowDownRight, ArrowUpRight, CalendarDays, Pencil, Percent, RefreshCw } from "lucide-react";
import { PAY_LABEL, type PayType } from "@/lib/bling/fees";
import { Button, Card, Badge, Modal, ErrorNote } from "@/components/ui";

interface Kpis {
  revenue: number;
  cost: number;
  tax: number;
  gross: number;
  net: number;
  margin: number;
  count: number;
  ticket: number;
  withNf: number;
  withoutNf: number;
  missingCost: number;
  fees: number;
  expenses: number;
}
interface Report {
  taxRate: number;
  kpis: Kpis;
  payments: Record<string, number>;
  expensesByCategory: Record<string, number>;
  machines: { id: string; name: string }[];
  prev: Kpis;
  series: { label: string; revenue: number; net: number }[];
  monthly: boolean;
  products: { name: string; qty: number; revenue: number; cost: number; fee: number; missing: boolean }[];
  sales: { id: string; date: string; source: string; number: string | null; customer: string | null; hasNf: boolean; status: string | null; revenue: number; cost: number; tax: number; missing: boolean; payMethod: string | null; payType: string | null; installments: number; fee: number; machineId: string | null; feeManual: boolean; parts: { type: string; amount: number; installments: number }[] }[];
  lastSync: string | null;
}

export type Preset = "hoje" | "ontem" | "7d" | "30d" | "mes" | "mesPassado" | "ano" | "custom";
export const PRESETS: [Preset, string][] = [
  ["hoje", "Hoje"],
  ["ontem", "Ontem"],
  ["7d", "Últimos 7 dias"],
  ["30d", "Últimos 30 dias"],
  ["mes", "Este mês"],
  ["mesPassado", "Mês passado"],
  ["ano", "Este ano"],
  ["custom", "Personalizado"],
];

const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export function range(p: Preset): [string, string] {
  const now = new Date();
  const t = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const add = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  switch (p) {
    case "hoje":
      return [ymd(t), ymd(t)];
    case "ontem":
      return [ymd(add(t, -1)), ymd(add(t, -1))];
    case "7d":
      return [ymd(add(t, -6)), ymd(t)];
    case "30d":
      return [ymd(add(t, -29)), ymd(t)];
    case "mesPassado":
      return [ymd(new Date(t.getFullYear(), t.getMonth() - 1, 1)), ymd(new Date(t.getFullYear(), t.getMonth(), 0))];
    case "ano":
      return [ymd(new Date(t.getFullYear(), 0, 1)), ymd(t)];
    default:
      return [ymd(new Date(t.getFullYear(), t.getMonth(), 1)), ymd(t)];
  }
}

function payGroup(t: string | null): "cartao" | "avista" | "sem" {
  if (t === "CREDITO" || t === "DEBITO") return "cartao";
  if (t === "PIX" || t === "DINHEIRO" || t === "BOLETO") return "avista";
  return "sem";
}
const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const brDate = (s: string) => s.split("-").reverse().join("/");
const pctStr = (n: number) => `${n.toFixed(1).replace(".", ",")}%`;

function Delta({ cur, prev, invert = false }: { cur: number; prev: number; invert?: boolean }) {
  if (!prev) return <span className="text-xs text-slate-400">sem período anterior</span>;
  const d = ((cur - prev) / Math.abs(prev)) * 100;
  const good = invert ? d <= 0 : d >= 0;
  const Icon = d >= 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={`inline-flex items-center gap-0.5 text-xs font-semibold ${good ? "text-emerald-600" : "text-red-600"}`}>
      <Icon size={14} /> {pctStr(Math.abs(d))} <span className="font-normal text-slate-400">vs. anterior</span>
    </span>
  );
}

function Kpi({ label, value, sub, accent }: { label: string; value: string; sub?: React.ReactNode; accent?: string }) {
  return (
    <Card className="p-5">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>
      <p className={`mt-2 text-[26px] font-semibold leading-tight ${accent || "text-slate-900"}`}>{value}</p>
      <div className="mt-1.5 min-h-[18px]">{sub}</div>
    </Card>
  );
}

function Chart({ data, monthly }: { data: Report["series"]; monthly: boolean }) {
  const max = Math.max(1, ...data.map((d) => Math.max(d.revenue, d.net)));
  const min = Math.min(0, ...data.map((d) => d.net));
  const H = 180;
  const scale = (v: number) => (Math.abs(v) / (max - min)) * H;
  const zero = (max / (max - min)) * H;
  const step = Math.max(1, Math.ceil(data.length / 12));
  return (
    <div>
      <div className="relative flex items-end gap-[3px]" style={{ height: H }}>
        <div className="absolute left-0 right-0 border-t border-dashed border-slate-200" style={{ top: zero }} />
        {data.map((d, i) => (
          <div key={d.label} className="group relative flex h-full flex-1 items-end justify-center gap-[2px]" style={{ paddingBottom: H - zero }}>
            <div className="w-1/2 max-w-[18px] rounded-t bg-slate-300" style={{ height: scale(d.revenue) }} />
            <div
              className={`w-1/2 max-w-[18px] ${d.net >= 0 ? "rounded-t bg-emerald-500" : "rounded-b bg-red-400"}`}
              style={d.net >= 0 ? { height: scale(d.net) } : { height: scale(d.net), marginBottom: -scale(d.net) }}
            />
            <div className="pointer-events-none absolute -top-2 z-10 hidden -translate-y-full whitespace-nowrap rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs text-white group-hover:block">
              <b>{monthly ? d.label.split("-").reverse().join("/") : brDate(d.label)}</b>
              <br />
              Faturamento: {brl(d.revenue)}
              <br />
              Lucro: {brl(d.net)}
            </div>
            <span className="sr-only">{i}</span>
          </div>
        ))}
      </div>
      <div className="mt-2 flex gap-[3px] text-[10px] text-slate-400">
        {data.map((d, i) => (
          <div key={d.label} className="flex-1 text-center">
            {i % step === 0 ? (monthly ? d.label.slice(5, 7) + "/" + d.label.slice(2, 4) : d.label.slice(8, 10) + "/" + d.label.slice(5, 7)) : ""}
          </div>
        ))}
      </div>
      <div className="mt-3 flex gap-4 text-xs text-slate-500">
        <span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-sm bg-slate-300" /> Faturamento</span>
        <span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-sm bg-emerald-500" /> Lucro líquido</span>
      </div>
    </div>
  );
}

export function FinanceDashboard({ connected }: { connected: boolean }) {
  const [preset, setPreset] = useState<Preset>("mes");
  const [[from, to], setRange] = useState<[string, string]>(range("mes"));
  const [custom, setCustom] = useState<[string, string]>(range("mes"));
  const [data, setData] = useState<Report | null>(null);
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [taxEdit, setTaxEdit] = useState<string | null>(null);
  const [tab, setTab] = useState<"produtos" | "vendas">("produtos");
  const [split, setSplit] = useState<{ id: string; label: string; total: number; parts: { type: PayType; amount: string; installments: string }[] } | null>(null);
  const money = (n: number) => n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const mask = (raw: string) => {
    const n = parseInt(raw.replace(/\D/g, "").slice(0, 11) || "0", 10) / 100;
    return n ? money(n) : "";
  };
  const num = (v: string) => Number((v || "0").replace(/\./g, "").replace(",", ".")) || 0;
  const saveSplit = async () => {
    if (!split) return;
    const res = await fetch(`/api/financeiro/sales/${split.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ parts: split.parts.map((p) => ({ type: p.type, amount: num(p.amount), installments: Number(p.installments) || 1 })), feeAmount: null }),
    });
    const d = await res.json();
    if (!res.ok) return setError(d.error || "Erro ao salvar");
    setSplit(null);
    load(from, to);
  };
  const [payFilter, setPayFilter] = useState<"todos" | "cartao" | "avista" | "sem">("todos");
  const quickPay = async (id: string, type: PayType, installments: number) => {
    const res = await fetch(`/api/financeiro/sales/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type, installments, machineId: data?.machines[0]?.id || null, feeAmount: null }),
    });
    const d = await res.json();
    if (!res.ok) return setError(d.error || "Erro ao salvar");
    load(from, to);
  };
  const [payEdit, setPayEdit] = useState<{ id: string; label: string; type: PayType; installments: string; machineId: string; fee: string } | null>(null);

  const savePay = async () => {
    if (!payEdit) return;
    const res = await fetch(`/api/financeiro/sales/${payEdit.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        // venda com pagamento dividido: mantém a divisão e só ajusta a taxa
        parts: (() => {
          const sale = data?.sales.find((x) => x.id === payEdit.id);
          return sale && sale.parts.length > 1 ? sale.parts : undefined;
        })(),
        type: payEdit.type,
        installments: Number(payEdit.installments) || 1,
        machineId: payEdit.machineId || null,
        feeAmount: payEdit.fee.trim() ? Number(payEdit.fee.replace(/\./g, "").replace(",", ".")) : null,
      }),
    });
    const d = await res.json();
    if (!res.ok) return setError(d.error || "Erro ao salvar");
    setPayEdit(null);
    load(from, to);
  };

  const load = useCallback(async (f: string, t: string) => {
    setLoading(true);
    const res = await fetch(`/api/financeiro/report?from=${f}&to=${t}`);
    const d = await res.json();
    setLoading(false);
    if (!res.ok) return setError(d.error || "Erro ao carregar");
    setData(d);
  }, []);

  useEffect(() => {
    load(from, to);
  }, [from, to, load]);

  const choose = (p: Preset) => {
    setPreset(p);
    if (p !== "custom") setRange(range(p));
  };

  const sync = async () => {
    setSyncing(true);
    setError(null);
    const res = await fetch("/api/financeiro/sales", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ from, to }),
    });
    const d = await res.json();
    setSyncing(false);
    if (!res.ok) return setError(d.error || "Erro ao atualizar vendas");
    load(from, to);
  };

  const saveTax = async () => {
    const rate = Number((taxEdit || "0").replace(",", "."));
    const res = await fetch("/api/financeiro/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ taxRate: rate }),
    });
    const d = await res.json();
    if (!res.ok) return setError(d.error || "Erro ao salvar imposto");
    setTaxEdit(null);
    load(from, to);
  };

  const k = data?.kpis;
  const p = data?.prev;
  const topProducts = useMemo(() => (data?.products || []).slice(0, 50), [data]);

  return (
    <div>
      {/* Filtro de período */}
      <Card className="mb-5 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <CalendarDays size={18} className="text-slate-400" />
          {PRESETS.map(([key, label]) => (
            <button
              key={key}
              onClick={() => choose(key)}
              className={`rounded-full px-3.5 py-1.5 text-sm transition ${preset === key ? "bg-slate-900 text-white" : "bg-slate-50 text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100"}`}
            >
              {label}
            </button>
          ))}
          <div className="ml-auto flex items-center gap-2">
            <Button variant="secondary" onClick={() => setTaxEdit(String(data?.taxRate ?? 0).replace(".", ","))}>
              <Percent size={15} /> Imposto: {pctStr(data?.taxRate ?? 0)}
            </Button>
            <Button onClick={sync} disabled={syncing || !connected}>
              <RefreshCw size={15} className={syncing ? "animate-spin" : ""} /> {syncing ? "Buscando vendas..." : "Atualizar vendas do Bling"}
            </Button>
          </div>
        </div>
        {preset === "custom" && (
          <div className="mt-3 flex flex-wrap items-end gap-3 border-t border-slate-100 pt-3">
            <label className="text-xs font-medium text-slate-500">
              De
              <input type="date" value={custom[0]} onChange={(e) => setCustom([e.target.value, custom[1]])} className="mt-1 block rounded-lg border border-slate-200 px-3 py-1.5 text-sm text-slate-800" />
            </label>
            <label className="text-xs font-medium text-slate-500">
              Até
              <input type="date" value={custom[1]} onChange={(e) => setCustom([custom[0], e.target.value])} className="mt-1 block rounded-lg border border-slate-200 px-3 py-1.5 text-sm text-slate-800" />
            </label>
            <Button onClick={() => custom[0] && custom[1] && custom[0] <= custom[1] && setRange(custom)}>Aplicar</Button>
          </div>
        )}
        <p className="mt-3 text-xs text-slate-400">
          Período: <b className="text-slate-600">{brDate(from)}</b> até <b className="text-slate-600">{brDate(to)}</b>
          {data?.lastSync && <> · vendas buscadas do Bling em {new Date(data.lastSync).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}</>}
          {" · "}clique em &quot;Atualizar vendas do Bling&quot; para trazer as vendas novas deste período.
        </p>
      </Card>

      <ErrorNote message={error} />

      {k && p && (
        <div className={loading ? "opacity-60 transition" : "transition"}>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Kpi label="Faturamento" value={brl(k.revenue)} sub={<Delta cur={k.revenue} prev={p.revenue} />} />
            <Kpi label="Custo dos produtos" value={brl(k.cost)} sub={<Delta cur={k.cost} prev={p.cost} invert />} />
            <Kpi label={`Impostos (${pctStr(data!.taxRate)})`} value={brl(k.tax)} sub={<span className="text-xs text-slate-400">sobre o faturamento</span>} />
            <Kpi
              label="Lucro líquido"
              value={brl(k.net)}
              accent={k.net >= 0 ? "text-emerald-600" : "text-red-600"}
              sub={<Delta cur={k.net} prev={p.net} />}
            />
          </div>
          <div className="mt-4 grid grid-cols-2 gap-4 xl:grid-cols-3 2xl:grid-cols-6">
            <Kpi label="Taxas de cartão" value={brl(k.fees)} sub={<Delta cur={k.fees} prev={p.fees} invert />} />
            <Kpi label="Outros custos" value={brl(k.expenses)} sub={<span className="text-xs text-slate-400">aluguel, combustível etc.</span>} />
            <Kpi label="Margem líquida" value={pctStr(k.margin)} sub={<span className="text-xs text-slate-400">Lucro bruto: {brl(k.gross)}</span>} />
            <Kpi label="Vendas" value={String(k.count)} sub={<Delta cur={k.count} prev={p.count} />} />
            <Kpi label="Ticket médio" value={brl(k.ticket)} sub={<Delta cur={k.ticket} prev={p.ticket} />} />
            <Kpi
              label="Com NF / Sem NF"
              value={`${brl(k.withNf)}`}
              sub={<span className="text-xs text-slate-500">Sem NF: {brl(k.withoutNf)}</span>}
            />
          </div>

          {k.missingCost > 0 && (
            <div className="mt-4 flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
              <AlertTriangle size={16} /> {k.missingCost} venda(s) têm item sem custo cadastrado — o lucro delas está maior do que o real. Corrija na aba
              &quot;Custos dos produtos&quot;.
            </div>
          )}

          <div className="mt-5 grid gap-4 lg:grid-cols-2">
            <Card className="p-5">
              <p className="mb-3 font-semibold text-slate-800">Formas de pagamento</p>
              {Object.entries(data!.payments).sort((a, b) => b[1] - a[1]).map(([t, v]) => (
                <div key={t} className="mb-2">
                  <div className="flex justify-between text-sm"><span>{PAY_LABEL[t as PayType] || t}</span><b>{brl(v)}</b></div>
                  <div className="mt-1 h-2 rounded-full bg-slate-100"><div className="h-2 rounded-full bg-sky-500" style={{ width: `${k.revenue ? (v / k.revenue) * 100 : 0}%` }} /></div>
                </div>
              ))}
              {!Object.keys(data!.payments).length && <p className="text-sm text-slate-400">Sem vendas no período.</p>}
            </Card>
            <Card className="p-5">
              <p className="mb-3 font-semibold text-slate-800">Outros custos por categoria</p>
              {Object.entries(data!.expensesByCategory).sort((a, b) => b[1] - a[1]).map(([c, v]) => (
                <div key={c} className="flex justify-between border-b border-slate-50 py-1.5 text-sm"><span>{c}</span><b>{brl(v)}</b></div>
              ))}
              {!Object.keys(data!.expensesByCategory).length && <p className="text-sm text-slate-400">Nenhum custo lançado. Cadastre na aba &quot;Outros custos&quot;.</p>}
            </Card>
          </div>

          <Card className="mt-5 p-5">
            <p className="mb-4 font-semibold text-slate-800">{data!.monthly ? "Faturamento e lucro por mês" : "Faturamento e lucro por dia"}</p>
            {k.count ? <Chart data={data!.series} monthly={data!.monthly} /> : <p className="py-10 text-center text-sm text-slate-400">Nenhuma venda neste período.</p>}
          </Card>

          <div className="mt-5 flex gap-2">
            {(["produtos", "vendas"] as const).map((t) => (
              <button key={t} onClick={() => setTab(t)} className={`rounded-lg px-3 py-1.5 text-sm font-medium ${tab === t ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"}`}>
                {t === "produtos" ? `Por produto (${data!.products.length})` : `Vendas (${data!.sales.length})`}
              </button>
            ))}
          </div>

          <Card className="mt-3 overflow-x-auto p-0">
            {tab === "produtos" ? (
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Produto</th>
                    <th className="px-4 py-3 text-right">Qtd</th>
                    <th className="px-4 py-3 text-right">Faturamento</th>
                    <th className="px-4 py-3 text-right">Custo</th>
                    <th className="px-4 py-3 text-right">Imposto</th>
                    <th className="px-4 py-3 text-right">Lucro</th>
                    <th className="px-4 py-3 text-right">Margem</th>
                  </tr>
                </thead>
                <tbody>
                  {topProducts.map((pr) => {
                    const tax = (pr.revenue * data!.taxRate) / 100;
                    const net = pr.revenue - pr.cost - tax - pr.fee;
                    return (
                      <tr key={pr.name} className="border-t border-slate-100">
                        <td className="px-4 py-3 font-medium text-slate-800">
                          {pr.name} {pr.missing && <Badge tone="amber">sem custo</Badge>}
                        </td>
                        <td className="px-4 py-3 text-right">{pr.qty.toLocaleString("pt-BR")}</td>
                        <td className="px-4 py-3 text-right">{brl(pr.revenue)}</td>
                        <td className="px-4 py-3 text-right">{brl(pr.cost)}</td>
                        <td className="px-4 py-3 text-right text-slate-500">{brl(tax)}</td>
                        <td className={`px-4 py-3 text-right font-semibold ${net >= 0 ? "text-emerald-700" : "text-red-600"}`}>{brl(net)}</td>
                        <td className="px-4 py-3 text-right">{pr.revenue ? pctStr((net / pr.revenue) * 100) : "—"}</td>
                      </tr>
                    );
                  })}
                  {!topProducts.length && (
                    <tr>
                      <td colSpan={7} className="px-4 py-10 text-center text-slate-400">Nenhuma venda neste período.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            ) : (
              <>
              <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-4 py-3">
                <span className="text-xs font-semibold uppercase text-slate-400">Tipo de venda</span>
                {(
                  [
                    ["todos", "Todas"],
                    ["cartao", "Cartão"],
                    ["avista", "À vista (Pix/dinheiro)"],
                    ["sem", "Não informado"],
                  ] as const
                ).map(([k, l]) => (
                  <button key={k} onClick={() => setPayFilter(k)} className={`rounded-full px-3 py-1 text-xs ${payFilter === k ? "bg-slate-900 text-white" : "bg-slate-50 text-slate-600 ring-1 ring-slate-200"}`}>
                    {l} ({data!.sales.filter((x) => k === "todos" || payGroup(x.payType) === k).length})
                  </button>
                ))}
              </div>
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Data</th>
                    <th className="px-4 py-3">Venda</th>
                    <th className="px-4 py-3">Cliente</th>
                    <th className="px-4 py-3">Pagamento</th>
                    <th className="px-4 py-3 text-right">Valor</th>
                    <th className="px-4 py-3 text-right">Custo</th>
                    <th className="px-4 py-3 text-right">Taxa cartão</th>
                    <th className="px-4 py-3 text-right">Lucro</th>
                  </tr>
                </thead>
                <tbody>
                  {data!.sales.filter((x) => payFilter === "todos" || payGroup(x.payType) === payFilter).map((s) => {
                    const net = s.revenue - s.cost - s.tax - s.fee;
                    return (
                      <tr key={s.id} className="border-t border-slate-100">
                        <td className="px-4 py-3 whitespace-nowrap">{brDate(s.date)}</td>
                        <td className="px-4 py-3">
                          <span className="font-medium text-slate-800">{s.source === "PEDIDO" ? `Pedido ${s.number}` : `NF ${s.number}`}</span>{" "}
                          {s.hasNf ? <Badge tone="green">com NF</Badge> : <Badge tone="gray">sem NF</Badge>}{" "}
                          {s.source === "NFE" && <Badge tone="amber">NF sem pedido</Badge>} {s.missing && <Badge tone="amber">sem custo</Badge>}
                        </td>
                        <td className="px-4 py-3 text-slate-600">{s.customer || "—"}</td>
                        <td className="px-4 py-3 text-slate-600">
                          {s.parts.length > 1 ? (
                            <div className="flex flex-wrap gap-1">
                              {s.parts.map((pt, i) => (
                                <Badge key={i} tone={pt.type === "CREDITO" || pt.type === "DEBITO" ? "blue" : "green"}>
                                  {PAY_LABEL[pt.type as PayType]}
                                  {pt.type === "CREDITO" ? ` ${pt.installments}x` : ""} · {brl(Number(pt.amount))}
                                </Badge>
                              ))}
                            </div>
                          ) : (
                          <div className="flex items-center gap-1">
                            <select
                              value={s.payType || "OUTRO"}
                              onChange={(e) => quickPay(s.id, e.target.value as PayType, s.installments || 1)}
                              className={`rounded-lg border px-2 py-1 text-xs ${payGroup(s.payType) === "sem" ? "border-amber-300 bg-amber-50 text-amber-800" : "border-slate-200 bg-white"}`}
                            >
                              {(Object.keys(PAY_LABEL) as PayType[]).map((t) => (
                                <option key={t} value={t}>{t === "OUTRO" ? "Não informado" : PAY_LABEL[t]}</option>
                              ))}
                            </select>
                            {s.payType === "CREDITO" && (
                              <select
                                value={s.installments || 1}
                                onChange={(e) => quickPay(s.id, "CREDITO", Number(e.target.value))}
                                className="rounded-lg border border-slate-200 bg-white px-1.5 py-1 text-xs"
                              >
                                {Array.from({ length: 21 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}x</option>)}
                              </select>
                            )}
                          </div>
                          )}
                          {s.payMethod && <span className="mt-0.5 block text-[11px] text-slate-400">Bling: {s.payMethod}</span>}
                          <button
                            className="mt-1 text-[11px] font-medium text-sky-600 hover:underline"
                            onClick={() =>
                              setSplit({
                                id: s.id,
                                label: `${s.source === "PEDIDO" ? "Pedido" : "NF"} ${s.number}`,
                                total: s.revenue,
                                parts: (s.parts.length > 1
                                  ? s.parts
                                  : [
                                      { type: "PIX", amount: 0, installments: 1 },
                                      { type: "CREDITO", amount: s.revenue, installments: s.installments || 1 },
                                    ]
                                ).map((p) => ({ type: p.type as PayType, amount: p.amount ? money(Number(p.amount)) : "", installments: String(p.installments || 1) })),
                              })
                            }
                          >
                            {s.parts.length > 1 ? "Editar divisão" : "+ Dividir pagamento"}
                          </button>
                        </td>
                        <td className="px-4 py-3 text-right">{brl(s.revenue)}</td>
                        <td className="px-4 py-3 text-right">{brl(s.cost)}</td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          {brl(s.fee)}{" "}
                          <button
                            title="Editar pagamento e taxa"
                            className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                            onClick={() =>
                              setPayEdit({
                                id: s.id,
                                label: `${s.source === "PEDIDO" ? "Pedido" : "NF"} ${s.number} · ${brl(s.revenue)}`,
                                type: (s.payType || "OUTRO") as PayType,
                                installments: String(s.installments || 1),
                                machineId: s.machineId || data!.machines[0]?.id || "",
                                fee: s.feeManual ? String(s.fee).replace(".", ",") : "",
                              })
                            }
                          >
                            <Pencil size={13} />
                          </button>
                          {s.feeManual && <span className="block text-[10px] text-sky-600">editado</span>}
                        </td>
                        <td className={`px-4 py-3 text-right font-semibold ${net >= 0 ? "text-emerald-700" : "text-red-600"}`}>{brl(net)}</td>
                      </tr>
                    );
                  })}
                  {!data!.sales.length && (
                    <tr>
                      <td colSpan={8} className="px-4 py-10 text-center text-slate-400">Nenhuma venda neste período.</td>
                    </tr>
                  )}
                </tbody>
              </table>
              </>
            )}
          </Card>
        </div>
      )}

      {split && (() => {
        const sum = split.parts.reduce((a, p) => a + num(p.amount), 0);
        const rest = Math.round((split.total - sum) * 100) / 100;
        return (
          <Modal open title={`Dividir pagamento · ${split.label}`} onClose={() => setSplit(null)}>
            <div className="space-y-3">
              <p className="text-sm text-slate-500">Valor da venda: <b>{brl(split.total)}</b></p>
              {split.parts.map((p, i) => (
                <div key={i} className="grid grid-cols-[1fr_130px_80px_32px] items-end gap-2">
                  <label className="text-xs text-slate-500">
                    Forma
                    <select
                      value={p.type}
                      onChange={(e) => setSplit({ ...split, parts: split.parts.map((x, j) => (j === i ? { ...x, type: e.target.value as PayType } : x)) })}
                      className="mt-0.5 w-full rounded-lg border border-slate-200 px-2 py-2 text-sm text-slate-800"
                    >
                      {(Object.keys(PAY_LABEL) as PayType[]).filter((t) => t !== "OUTRO").map((t) => <option key={t} value={t}>{PAY_LABEL[t]}</option>)}
                    </select>
                  </label>
                  <label className="text-xs text-slate-500">
                    Valor (R$)
                    <input
                      inputMode="numeric"
                      value={p.amount}
                      onChange={(e) => setSplit({ ...split, parts: split.parts.map((x, j) => (j === i ? { ...x, amount: mask(e.target.value) } : x)) })}
                      className="mt-0.5 w-full rounded-lg border border-slate-200 px-2 py-2 text-sm text-slate-800"
                      placeholder="0,00"
                    />
                  </label>
                  <label className="text-xs text-slate-500">
                    Parcelas
                    <select
                      disabled={p.type !== "CREDITO"}
                      value={p.installments}
                      onChange={(e) => setSplit({ ...split, parts: split.parts.map((x, j) => (j === i ? { ...x, installments: e.target.value } : x)) })}
                      className="mt-0.5 w-full rounded-lg border border-slate-200 px-1 py-2 text-sm text-slate-800 disabled:bg-slate-50 disabled:text-slate-300"
                    >
                      {Array.from({ length: 21 }, (_, n) => n + 1).map((n) => <option key={n} value={n}>{n}x</option>)}
                    </select>
                  </label>
                  <button
                    title="Remover"
                    disabled={split.parts.length <= 1}
                    onClick={() => setSplit({ ...split, parts: split.parts.filter((_, j) => j !== i) })}
                    className="mb-1 rounded p-1.5 text-red-500 hover:bg-red-50 disabled:opacity-30"
                  >
                    ✕
                  </button>
                </div>
              ))}
              <div className="flex items-center justify-between">
                <button
                  disabled={split.parts.length >= 5}
                  onClick={() => setSplit({ ...split, parts: [...split.parts, { type: "DINHEIRO", amount: rest > 0 ? money(rest) : "", installments: "1" }] })}
                  className="text-sm font-medium text-sky-600 hover:underline disabled:opacity-40"
                >
                  + Adicionar forma
                </button>
                <span className={`text-sm font-semibold ${Math.abs(rest) <= 0.05 ? "text-emerald-600" : "text-amber-600"}`}>
                  {Math.abs(rest) <= 0.05 ? "✓ Valores conferem" : rest > 0 ? `Faltam ${brl(rest)}` : `Passou ${brl(-rest)}`}
                </span>
              </div>
              <p className="text-xs text-slate-400">A taxa da maquininha é calculada só sobre a parte paga no cartão.</p>
              <div className="flex justify-end gap-2">
                <Button variant="secondary" onClick={() => setSplit(null)}>Cancelar</Button>
                <Button onClick={saveSplit} disabled={Math.abs(rest) > 0.05}>Salvar</Button>
              </div>
            </div>
          </Modal>
        );
      })()}

      {payEdit && (
        <Modal open title={`Pagamento · ${payEdit.label}`} onClose={() => setPayEdit(null)}>
          <div className="space-y-4">
            <label className="block text-sm font-medium text-slate-700">
              Forma de pagamento
              <select value={payEdit.type} onChange={(e) => setPayEdit({ ...payEdit, type: e.target.value as PayType })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2">
                {(Object.keys(PAY_LABEL) as PayType[]).map((t) => (
                  <option key={t} value={t}>{PAY_LABEL[t]}</option>
                ))}
              </select>
            </label>
            {(payEdit.type === "CREDITO" || payEdit.type === "DEBITO") && (
              <div className="grid grid-cols-2 gap-3">
                <label className="block text-sm font-medium text-slate-700">
                  Maquininha
                  <select value={payEdit.machineId} onChange={(e) => setPayEdit({ ...payEdit, machineId: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2">
                    {data?.machines.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                  </select>
                </label>
                {payEdit.type === "CREDITO" && (
                  <label className="block text-sm font-medium text-slate-700">
                    Parcelas
                    <input type="number" min={1} max={24} value={payEdit.installments} onChange={(e) => setPayEdit({ ...payEdit, installments: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2" />
                  </label>
                )}
              </div>
            )}
            <label className="block text-sm font-medium text-slate-700">
              Taxa em R$ (opcional)
              <input value={payEdit.fee} onChange={(e) => setPayEdit({ ...payEdit, fee: e.target.value.replace(/[^\d.,]/g, "") })} placeholder="Deixe vazio para calcular pela maquininha" className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2" />
            </label>
            <p className="text-xs text-slate-400">As taxas de cada maquininha são editadas em Simulador de cartão.</p>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setPayEdit(null)}>Cancelar</Button>
              <Button onClick={savePay}>Salvar</Button>
            </div>
          </div>
        </Modal>
      )}

      {taxEdit !== null && (
        <Modal open title="Imposto sobre o faturamento" onClose={() => setTaxEdit(null)}>
          <div className="space-y-4">
            <p className="text-sm text-slate-500">
              Informe a alíquota total que você paga sobre as vendas (ex.: Simples Nacional). Ela é descontada do faturamento para calcular o lucro líquido.
            </p>
            <label className="block text-sm font-medium text-slate-700">
              Alíquota (%)
              <input
                autoFocus
                value={taxEdit}
                onChange={(e) => setTaxEdit(e.target.value.replace(/[^\d.,]/g, ""))}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2"
                placeholder="Ex.: 6,5"
              />
            </label>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setTaxEdit(null)}>Cancelar</Button>
              <Button onClick={saveTax}>Salvar</Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
