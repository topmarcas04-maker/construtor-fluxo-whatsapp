"use client";

import { useEffect, useMemo, useState } from "react";
import { Card } from "@/components/ui";

type Channel = "ml" | "shopee";

interface Inputs {
  price: string;
  qty: string;
  productCost: string;
  packaging: string;
  // Mercado Livre
  mlFee: string;
  mlFeeMode: "R$" | "%";
  mlShipping: string;
  // Shopee
  spCommission: string;
  spFixed: string;
  spFreeShipping: boolean;
  spFreeShippingPct: string;
  spCap: string;
  spShipping: string;
  // Impostos
  simplesPct: string;
  icmsSale: string;
  icmsCredit: string;
  pisCofins: string;
  creditPackaging: boolean;
  irBracket: "24" | "34";
}

const DEFAULTS: Inputs = {
  price: "22,90",
  qty: "1",
  productCost: "6,00",
  packaging: "0,50",
  mlFee: "2,75",
  mlFeeMode: "R$",
  mlShipping: "6,95",
  spCommission: "14",
  spFixed: "4,00",
  spFreeShipping: true,
  spFreeShippingPct: "6",
  spCap: "100,00",
  spShipping: "0,00",
  simplesPct: "6",
  icmsSale: "18",
  icmsCredit: "12",
  pisCofins: "9,25",
  creditPackaging: false,
  irBracket: "24",
};

const KEY = "sdr-fin-calculadora-v1";
const n = (v: string) => Number(String(v || "0").replace(/\./g, "").replace(",", ".")) || 0;
const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const pct = (v: number) => `${v.toFixed(1).replace(".", ",")}%`;

function Field({ label, value, onChange, prefix, suffix, hint }: { label: string; value: string; onChange: (v: string) => void; prefix?: string; suffix?: string; hint?: string }) {
  return (
    <label className="block text-xs font-medium text-slate-500">
      {label}
      <div className="mt-1 flex items-center rounded-lg border border-slate-200 bg-white px-2.5 focus-within:ring-2 focus-within:ring-slate-200">
        {prefix && <span className="mr-1.5 text-sm text-slate-400">{prefix}</span>}
        <input value={value} onChange={(e) => onChange(e.target.value.replace(/[^\d.,]/g, ""))} inputMode="decimal" className="w-full bg-transparent py-2 text-sm text-slate-800 outline-none" />
        {suffix && <span className="ml-1.5 text-sm text-slate-400">{suffix}</span>}
      </div>
      {hint && <span className="mt-0.5 block text-[11px] font-normal text-slate-400">{hint}</span>}
    </label>
  );
}

function Row({ label, value, strong, muted, negative }: { label: string; value: number; strong?: boolean; muted?: boolean; negative?: boolean }) {
  return (
    <div className={`flex justify-between py-1.5 text-sm ${strong ? "border-t border-slate-200 pt-2.5 font-semibold text-slate-900" : muted ? "text-slate-400" : "text-slate-600"}`}>
      <span>{label}</span>
      <span className={negative && value < 0 ? "text-red-600" : ""}>{brl(value)}</span>
    </div>
  );
}

export function FinanceCalculator() {
  const [ch, setCh] = useState<Channel>("ml");
  const [f, setF] = useState<Inputs>(DEFAULTS);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(KEY);
      if (saved) setF({ ...DEFAULTS, ...JSON.parse(saved) });
    } catch {
      /* sem armazenamento */
    }
  }, []);
  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(f));
    } catch {
      /* sem armazenamento */
    }
  }, [f]);

  const set = <K extends keyof Inputs>(k: K) => (v: Inputs[K]) => setF((o) => ({ ...o, [k]: v }));

  const r = useMemo(() => {
    const qty = Math.max(1, Math.round(n(f.qty)));
    const price = n(f.price);
    const revenue = price * qty;
    const product = n(f.productCost) * qty;
    const packaging = n(f.packaging) * qty;

    let fee: number;
    let shipping: number;
    if (ch === "ml") {
      fee = (f.mlFeeMode === "%" ? (price * n(f.mlFee)) / 100 : n(f.mlFee)) * qty;
      shipping = n(f.mlShipping);
    } else {
      const commPct = n(f.spCommission) + (f.spFreeShipping ? n(f.spFreeShippingPct) : 0);
      const perItem = Math.min((price * commPct) / 100, n(f.spCap) || Infinity);
      fee = (perItem + n(f.spFixed)) * qty;
      shipping = n(f.spShipping);
    }
    const marketplace = fee + shipping;
    const received = revenue - marketplace;
    const beforeTax = revenue - marketplace - product - packaging;

    // Simples
    const simplesTax = (revenue * n(f.simplesPct)) / 100;
    const simplesNet = beforeTax - simplesTax;

    // Lucro real
    const icmsSale = (revenue * n(f.icmsSale)) / 100;
    const icmsCredit = (product * n(f.icmsCredit)) / 100;
    const icms = Math.max(0, icmsSale - icmsCredit);
    const pc = n(f.pisCofins) / 100;
    const pisDebit = (revenue - icmsSale) * pc;
    const pisCredit = (product - icmsCredit) * pc + shipping * pc + (f.creditPackaging ? packaging * pc : 0);
    const pis = Math.max(0, pisDebit - pisCredit);
    const profitBeforeIr = beforeTax - icms - pis;
    const irRate = Number(f.irBracket) / 100;
    const ir = Math.max(0, profitBeforeIr * irRate);
    const realNet = profitBeforeIr - ir;

    return { qty, revenue, product, packaging, fee, shipping, marketplace, received, beforeTax, simplesTax, simplesNet, icms, icmsSale, icmsCredit, pis, pisDebit, pisCredit, profitBeforeIr, ir, realNet };
  }, [f, ch]);

  const best = r.simplesNet >= r.realNet ? "simples" : "real";

  return (
    <div>
      <div className="mb-4 flex gap-1 rounded-xl bg-slate-100 p-1 w-fit">
        {(
          [
            ["ml", "Mercado Livre"],
            ["shopee", "Shopee"],
          ] as const
        ).map(([k, l]) => (
          <button key={k} onClick={() => setCh(k)} className={`rounded-lg px-4 py-2 text-sm font-medium ${ch === k ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"}`}>
            {l}
          </button>
        ))}
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,420px)_1fr]">
        {/* Entradas */}
        <div className="space-y-4">
          <Card className="p-4">
            <p className="mb-3 text-sm font-semibold text-slate-800">Produto</p>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Preço de venda (unidade)" prefix="R$" value={f.price} onChange={set("price")} />
              <Field label="Quantidade no pedido" value={f.qty} onChange={set("qty")} hint="Para kit/atacado" />
              <Field label="Custo do produto (unidade)" prefix="R$" value={f.productCost} onChange={set("productCost")} />
              <Field label="Embalagem (unidade)" prefix="R$" value={f.packaging} onChange={set("packaging")} />
            </div>
          </Card>

          {ch === "ml" ? (
            <Card className="p-4">
              <p className="mb-3 text-sm font-semibold text-slate-800">Mercado Livre</p>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Field label="Taxa de venda (por unidade)" prefix={f.mlFeeMode === "R$" ? "R$" : undefined} suffix={f.mlFeeMode === "%" ? "%" : undefined} value={f.mlFee} onChange={set("mlFee")} />
                  <div className="mt-1 flex gap-1">
                    {(["R$", "%"] as const).map((m) => (
                      <button key={m} onClick={() => set("mlFeeMode")(m)} className={`rounded px-2 py-0.5 text-[11px] ${f.mlFeeMode === m ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-500"}`}>
                        em {m}
                      </button>
                    ))}
                  </div>
                </div>
                <Field label="Frete / envio (pedido)" prefix="R$" value={f.mlShipping} onChange={set("mlShipping")} hint="Valor do “Custo de envio”" />
              </div>
              <p className="mt-2 text-[11px] text-slate-400">Copie os valores do “Resumo de custos” do anúncio no Mercado Livre.</p>
            </Card>
          ) : (
            <Card className="p-4">
              <p className="mb-3 text-sm font-semibold text-slate-800">Shopee</p>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Comissão" suffix="%" value={f.spCommission} onChange={set("spCommission")} />
                <Field label="Tarifa fixa por item" prefix="R$" value={f.spFixed} onChange={set("spFixed")} />
                <div className="col-span-2 flex items-center gap-2 text-sm text-slate-600">
                  <input type="checkbox" checked={f.spFreeShipping} onChange={(e) => set("spFreeShipping")(e.target.checked)} />
                  Participa do programa de frete grátis
                  {f.spFreeShipping && (
                    <span className="ml-auto w-24">
                      <Field label="" suffix="%" value={f.spFreeShippingPct} onChange={set("spFreeShippingPct")} />
                    </span>
                  )}
                </div>
                <Field label="Teto da comissão por item" prefix="R$" value={f.spCap} onChange={set("spCap")} hint="Deixe 0 se não houver" />
                <Field label="Frete pago por você (se houver)" prefix="R$" value={f.spShipping} onChange={set("spShipping")} />
              </div>
              <p className="mt-2 text-[11px] text-slate-400">
                Valores iniciais aproximados da Shopee. As taxas mudam com frequência e por categoria/tipo de vendedor: confira na sua Central do Vendedor e ajuste aqui.
              </p>
            </Card>
          )}

          <Card className="p-4">
            <p className="mb-3 text-sm font-semibold text-slate-800">Impostos</p>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Simples Nacional" suffix="%" value={f.simplesPct} onChange={set("simplesPct")} hint="Alíquota efetiva do DAS" />
              <Field label="PIS/COFINS (lucro real)" suffix="%" value={f.pisCofins} onChange={set("pisCofins")} />
              <Field label="ICMS na venda" suffix="%" value={f.icmsSale} onChange={set("icmsSale")} />
              <Field label="ICMS da nota de compra" suffix="%" value={f.icmsCredit} onChange={set("icmsCredit")} hint="12% outro estado · 4% importado · 0 sem crédito" />
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-3 text-sm text-slate-600">
              <span className="text-xs font-medium text-slate-500">IRPJ + CSLL:</span>
              {(
                [
                  ["24", "24% (lucro até R$ 20 mil/mês)"],
                  ["34", "34% (acima de R$ 20 mil/mês)"],
                ] as const
              ).map(([k, l]) => (
                <label key={k} className="flex items-center gap-1.5">
                  <input type="radio" checked={f.irBracket === k} onChange={() => set("irBracket")(k)} /> {l}
                </label>
              ))}
            </div>
            <label className="mt-2 flex items-center gap-2 text-sm text-slate-600">
              <input type="checkbox" checked={f.creditPackaging} onChange={(e) => set("creditPackaging")(e.target.checked)} /> Embalagem gera crédito de PIS/COFINS
            </label>
            <button onClick={() => setF(DEFAULTS)} className="mt-3 text-xs text-slate-400 hover:text-slate-600 hover:underline">
              Voltar aos valores iniciais
            </button>
          </Card>
        </div>

        {/* Resultados */}
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <Card className="p-4">
              <p className="text-xs font-semibold uppercase text-slate-500">Você recebe do marketplace</p>
              <p className="mt-1 text-2xl font-semibold text-slate-900">{brl(r.received)}</p>
              <p className="text-xs text-slate-400">{r.revenue ? pct((r.received / r.revenue) * 100) : "—"} da venda</p>
            </Card>
            <Card className={`p-4 ${best === "simples" ? "ring-2 ring-emerald-400" : ""}`}>
              <p className="text-xs font-semibold uppercase text-slate-500">Lucro no Simples ({f.simplesPct}%)</p>
              <p className={`mt-1 text-2xl font-semibold ${r.simplesNet >= 0 ? "text-emerald-600" : "text-red-600"}`}>{brl(r.simplesNet)}</p>
              <p className="text-xs text-slate-400">
                {r.revenue ? pct((r.simplesNet / r.revenue) * 100) : "—"} da venda{r.qty > 1 ? ` · ${brl(r.simplesNet / r.qty)}/un.` : ""}
              </p>
            </Card>
            <Card className={`p-4 ${best === "real" ? "ring-2 ring-emerald-400" : ""}`}>
              <p className="text-xs font-semibold uppercase text-slate-500">Lucro no Lucro Real</p>
              <p className={`mt-1 text-2xl font-semibold ${r.realNet >= 0 ? "text-emerald-600" : "text-red-600"}`}>{brl(r.realNet)}</p>
              <p className="text-xs text-slate-400">
                {r.revenue ? pct((r.realNet / r.revenue) * 100) : "—"} da venda{r.qty > 1 ? ` · ${brl(r.realNet / r.qty)}/un.` : ""}
              </p>
            </Card>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card className="p-5">
              <p className="mb-2 font-semibold text-slate-800">Relatório · Simples Nacional</p>
              <Row label={`Venda${r.qty > 1 ? ` (${r.qty} un.)` : ""}`} value={r.revenue} />
              <Row label={ch === "ml" ? "(−) Taxa Mercado Livre" : "(−) Comissão + tarifa Shopee"} value={-r.fee} />
              <Row label="(−) Frete" value={-r.shipping} />
              <Row label="(−) Custo do produto" value={-r.product} />
              <Row label="(−) Embalagem" value={-r.packaging} />
              <Row label="= Lucro antes do imposto" value={r.beforeTax} muted />
              <Row label={`(−) Simples ${f.simplesPct}% sobre a venda`} value={-r.simplesTax} />
              <Row label="= Lucro líquido" value={r.simplesNet} strong negative />
              <p className="mt-2 text-xs text-slate-400">
                Imposto sobre o lucro: {r.beforeTax > 0 ? pct((r.simplesTax / r.beforeTax) * 100) : "—"} · Margem líquida: {r.revenue ? pct((r.simplesNet / r.revenue) * 100) : "—"}
              </p>
            </Card>

            <Card className="p-5">
              <p className="mb-2 font-semibold text-slate-800">Relatório · Lucro Real</p>
              <Row label={`Venda${r.qty > 1 ? ` (${r.qty} un.)` : ""}`} value={r.revenue} />
              <Row label={ch === "ml" ? "(−) Taxa Mercado Livre" : "(−) Comissão + tarifa Shopee"} value={-r.fee} />
              <Row label="(−) Frete" value={-r.shipping} />
              <Row label="(−) Custo do produto" value={-r.product} />
              <Row label="(−) Embalagem" value={-r.packaging} />
              <Row label="= Lucro antes dos impostos" value={r.beforeTax} muted />
              <Row label={`(−) ICMS (${f.icmsSale}% venda ${brl(r.icmsSale)} − crédito ${brl(r.icmsCredit)})`} value={-r.icms} />
              <Row label={`(−) PIS/COFINS (${brl(r.pisDebit)} − créditos ${brl(r.pisCredit)})`} value={-r.pis} />
              <Row label="= Lucro antes do IR" value={r.profitBeforeIr} muted />
              <Row label={`(−) IRPJ + CSLL ${f.irBracket}%`} value={-r.ir} />
              <Row label="= Lucro líquido" value={r.realNet} strong negative />
              <p className="mt-2 text-xs text-slate-400">
                Imposto sobre o lucro: {r.beforeTax > 0 ? pct(((r.icms + r.pis + r.ir) / r.beforeTax) * 100) : "—"} · Margem líquida: {r.revenue ? pct((r.realNet / r.revenue) * 100) : "—"}
              </p>
            </Card>
          </div>

          <Card className="p-4 text-sm">
            {r.simplesNet === r.realNet ? (
              <span>Os dois regimes dão o mesmo lucro nesta condição.</span>
            ) : (
              <span>
                Nesta condição, o <b>{best === "simples" ? "Simples" : "Lucro Real"}</b> dá <b>{brl(Math.abs(r.simplesNet - r.realNet))}</b> a mais por pedido
                {r.qty > 1 ? ` (${brl(Math.abs(r.simplesNet - r.realNet) / r.qty)} por unidade)` : ""}.
              </span>
            )}
            <p className="mt-1 text-xs text-slate-400">
              Simulação. No lucro real, a taxa do marketplace abate do IR mas, em regra, não gera crédito de PIS/COFINS; o frete na venda gera. ICMS-ST, DIFAL e o
              adicional do IRPJ dependem do caso — confirme com o contador.
            </p>
          </Card>
        </div>
      </div>
    </div>
  );
}
