"use client";

import { useEffect, useMemo, useState } from "react";
import { MessageSquare, Pencil, Plus, ChevronLeft, ChevronRight, Trash2, X, Sparkles, Search, Megaphone, ChevronsLeftRight } from "lucide-react";
import type { Lead, Seller } from "@/lib/types/sdr";
import { leadDisplayName, TAG_DOT_CLASSES } from "@/lib/types/sdr";
import { columnOfLead, funnelOfLead, COLUMN_COLORS, type FunnelColumn, type FunnelWithColumns } from "@/lib/funnel/common";

interface Props {
  leads: Lead[];
  sellers: Seller[];
  funnels: FunnelWithColumns[];
  funnelId: string | null;
  onSelectFunnel: (id: string) => void;
  onFunnelsChanged: (list: FunnelWithColumns[]) => void;
  onLeadUpdated: () => void;
  onOpenConversation: (leadId: string) => void;
  canEdit: boolean;
  /** Pode criar/renomear/apagar colunas */
  canManageColumns: boolean;
}

/** Cor padrão das colunas fixas */
const KIND_COLOR: Record<string, string> = {
  FIRST_CONTACT: "cyan",
  SECOND_CONTACT: "violet",
  HOT_LEAD: "orange",
  SALE: "emerald",
  CUSTOM: "slate",
};

export const DOT_CLASS: Record<string, string> = {
  slate: "bg-slate-400",
  blue: "bg-blue-500",
  violet: "bg-violet-500",
  amber: "bg-amber-500",
  orange: "bg-orange-500",
  emerald: "bg-emerald-500",
  rose: "bg-rose-500",
  cyan: "bg-sky-500",
};

export function columnDot(c: { color: string | null; kind: string }) {
  return DOT_CLASS[c.color || KIND_COLOR[c.kind] || "slate"] || "bg-slate-400";
}

const KIND_HINT: Record<string, string> = {
  FIRST_CONTACT: "Coluna fixa: todo lead novo começa aqui.",
  SECOND_CONTACT: "Coluna fixa: a IA move para cá quando a conversa avança.",
  HOT_LEAD: "Coluna fixa: a IA move para cá quando o cliente quer comprar, agenda ou é passado ao vendedor.",
  SALE: "Coluna fixa: vendas fechadas. Só uma pessoa move o card para cá, e a IA para de responder.",
};

async function api(url: string, method: string, body?: unknown) {
  const r = await fetch(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await r.json().catch(() => null);
  if (!r.ok) throw new Error(data?.error || "Não foi possível salvar");
  return data;
}

function ColumnEditor({
  column,
  funnelId,
  onClose,
  onSaved,
}: {
  column: FunnelColumn | null;
  funnelId: string | null;
  onClose: () => void;
  onSaved: (cols: FunnelColumn[]) => void;
}) {
  const [name, setName] = useState(column?.name || "");
  const [color, setColor] = useState(column?.color || (column ? KIND_COLOR[column.kind] : "blue") || "blue");
  const [aiRule, setAiRule] = useState(column?.aiRule || "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isCustom = !column || column.kind === "CUSTOM";

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const body: Record<string, unknown> = { name, color };
      if (!column || column.kind !== "SALE") body.aiRule = isCustom ? aiRule : undefined;
      onSaved(column ? await api(`/api/sdr/columns/${column.id}`, "PATCH", body) : await api("/api/sdr/columns", "POST", { ...body, funnelId }));
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!column || !confirm(`Apagar a coluna "${column.name}"? Os leads dela voltam para a coluna da etapa em que estão.`)) return;
    try {
      onSaved(await api(`/api/sdr/columns/${column.id}`, "DELETE"));
      onClose();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div className="w-full max-w-md rounded-2xl bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <h3 className="font-semibold text-slate-900">{column ? "Editar coluna" : "Nova coluna"}</h3>
          <button onClick={onClose} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100" aria-label="Fechar">
            <X size={18} />
          </button>
        </div>
        <div className="space-y-4 px-5 py-4">
          <label className="block">
            <span className="text-sm font-medium text-slate-700">Nome</span>
            <input
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex.: Ligação, Aguardando pagamento..."
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-[var(--accent)]"
            />
          </label>
          <div>
            <span className="text-sm font-medium text-slate-700">Cor</span>
            <div className="mt-1.5 flex flex-wrap gap-2">
              {COLUMN_COLORS.map((c) => (
                <button
                  key={c}
                  onClick={() => setColor(c)}
                  className={`h-7 w-7 rounded-full ${DOT_CLASS[c]} ${color === c ? "ring-2 ring-slate-900 ring-offset-2" : ""}`}
                  aria-label={c}
                />
              ))}
            </div>
          </div>
          {isCustom ? (
            <label className="block">
              <span className="flex items-center gap-1.5 text-sm font-medium text-slate-700">
                <Sparkles size={14} className="text-violet-600" /> A IA coloca o lead aqui quando... (opcional)
              </span>
              <textarea
                value={aiRule}
                onChange={(e) => setAiRule(e.target.value)}
                rows={3}
                placeholder="Ex.: O cliente pediu para receber uma ligação."
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-[var(--accent)]"
              />
              <span className="mt-1 block text-xs text-slate-500">Deixe vazio para só a equipe mover os cards para esta coluna.</span>
            </label>
          ) : (
            <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500">{KIND_HINT[column!.kind]}</p>
          )}
          {error && <p className="text-sm text-red-600">{error}</p>}
        </div>
        <div className="flex items-center justify-between border-t border-slate-100 px-5 py-4">
          {column?.kind === "CUSTOM" ? (
            <button onClick={remove} className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 px-3 py-2 text-sm font-medium text-red-600 hover:bg-red-50">
              <Trash2 size={15} /> Apagar
            </button>
          ) : (
            <span />
          )}
          <button onClick={save} disabled={saving || !name.trim()} className="btn-primary rounded-lg px-4 py-2 text-sm font-semibold disabled:opacity-50">
            {saving ? "Salvando..." : "Salvar"}
          </button>
        </div>
      </div>
    </div>
  );
}

/** "há 5 min", "há 2 h", "há 3 d" */
function ago(iso: string | null | undefined) {
  if (!iso) return "";
  const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (m < 60) return `há ${m} min`;
  const h = Math.round(m / 60);
  if (h < 24) return `há ${h} h`;
  return `há ${Math.round(h / 24)} d`;
}
const plain = (v: string) => v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
function readLS<T>(k: string, def: T): T {
  try {
    const v = localStorage.getItem(k);
    return v ? (JSON.parse(v) as T) : def;
  } catch {
    return def;
  }
}
function writeLS(k: string, v: unknown) {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch {}
}

function currency(value: number) {
  return value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

/** Criar / renomear / apagar funil */
function FunnelEditor({
  funnel,
  sellers,
  onClose,
  onSaved,
}: {
  funnel: FunnelWithColumns | null;
  sellers: Seller[];
  onClose: () => void;
  onSaved: (list: FunnelWithColumns[]) => void;
}) {
  const [name, setName] = useState(funnel?.name || "");
  const [sellerIds, setSellerIds] = useState<string[]>(funnel?.sellerIds || []);
  const [kwText, setKwText] = useState((funnel?.keywords || []).join(", "));
  const keywords = kwText.split(",").map((k) => k.trim()).filter(Boolean);
  const [anyAd, setAnyAd] = useState(!!funnel?.adRule?.anyAd);
  const [adIdsText, setAdIdsText] = useState((funnel?.adRule?.adIds || []).join(", "));
  const [moveExisting, setMoveExisting] = useState(funnel?.adRule?.moveExisting ?? true);
  const adRule = { anyAd, adIds: adIdsText.split(/[\s,;]+/).map((x) => x.replace(/\D/g, "")).filter((x) => x.length >= 6), moveExisting };
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      if (funnel) {
        onSaved(await api(`/api/sdr/funnels/${funnel.id}`, "PATCH", { name, sellerIds, keywords, ...(funnel.isDefault ? {} : { adRule }) }));
      } else {
        const list: FunnelWithColumns[] = await api("/api/sdr/funnels", "POST", { name });
        const added = list.find((f) => f.name === name.trim() && !f.isDefault && !(f.sellerIds || []).length);
        onSaved(added ? await api(`/api/sdr/funnels/${added.id}`, "PATCH", { sellerIds, keywords, adRule }) : list);
      }
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };
  const remove = async () => {
    if (!funnel || !confirm(`Apagar o funil "${funnel.name}"? Os cards dele voltam para o funil principal, na mesma etapa.`)) return;
    try {
      onSaved(await api(`/api/sdr/funnels/${funnel.id}`, "DELETE"));
      onClose();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div className="w-full max-w-md rounded-2xl bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <h3 className="font-semibold text-slate-900">{funnel ? "Editar funil" : "Novo funil"}</h3>
          <button onClick={onClose} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100" aria-label="Fechar">
            <X size={18} />
          </button>
        </div>
        <div className="space-y-3 px-5 py-4">
          <label className="block">
            <span className="text-sm font-medium text-slate-700">Nome</span>
            <input
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && name.trim() && save()}
              placeholder="Ex.: Scooters, Planos, Serviços"
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-[var(--accent)]"
            />
          </label>
          <div>
            <span className="text-sm font-medium text-slate-700">Vendedores deste funil</span>
            <p className="text-xs text-slate-500">Os leads deste funil só são passados para os vendedores marcados (em rodízio). Nenhum marcado = qualquer vendedor.</p>
            <div className="mt-2 flex max-h-40 flex-wrap gap-1.5 overflow-y-auto">
              {sellers.length ? (
                sellers.map((s) => {
                  const on = sellerIds.includes(s.id);
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setSellerIds(on ? sellerIds.filter((x) => x !== s.id) : [...sellerIds, s.id])}
                      className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${
                        on ? "border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--accent)]" : "border-slate-200 text-slate-500 hover:border-slate-300"
                      } ${s.active ? "" : "opacity-50"}`}
                    >
                      {s.name}
                    </button>
                  );
                })
              ) : (
                <span className="text-xs text-slate-400">Nenhum vendedor cadastrado.</span>
              )}
            </div>
          </div>
          <label className="block">
            <span className="text-sm font-medium text-slate-700">Palavras-chave da 1ª mensagem (anúncios)</span>
            <p className="text-xs text-slate-500">
              Separe por vírgula. Ex.: a mensagem pronta do anúncio. Quando um contato novo chega com uma delas (ou o título do anúncio tem),
              o card já entra neste funil.
            </p>
            <input
              value={kwText}
              onChange={(e) => setKwText(e.target.value)}
              placeholder="Ex.: Bike Rider, Black Friday"
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-[var(--accent)]"
            />
          </label>
          {!funnel?.isDefault && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3">
              <span className="flex items-center gap-1.5 text-sm font-semibold text-slate-800">
                <Megaphone size={14} className="text-amber-600" /> Leads de anúncios (Meta)
              </span>
              <label className="mt-2 flex items-start gap-2 text-sm text-slate-700">
                <input type="checkbox" className="mt-0.5" checked={anyAd} onChange={(e) => setAnyAd(e.target.checked)} />
                <span>
                  Todo lead que chegar por <b>qualquer anúncio</b> (Facebook, Instagram ou WhatsApp) entra aqui
                  <span className="block text-xs text-slate-500">Só um funil pode ter essa opção. Anúncios com ID ou palavra-chave de outro funil vão para o funil deles.</span>
                </span>
              </label>
              <label className="mt-2 block">
                <span className="text-xs font-medium text-slate-700">IDs dos anúncios (opcional)</span>
                <input
                  value={adIdsText}
                  onChange={(e) => setAdIdsText(e.target.value)}
                  placeholder="Ex.: 120250841613450008, 120250841613470008"
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-[var(--accent)]"
                />
                <span className="mt-1 block text-xs text-slate-500">No Gerenciador de Anúncios: coluna “ID do anúncio”. Leads desses anúncios entram aqui mesmo sem palavra-chave.</span>
              </label>
              <label className="mt-2 flex items-start gap-2 text-sm text-slate-700">
                <input type="checkbox" className="mt-0.5" checked={moveExisting} onChange={(e) => setMoveExisting(e.target.checked)} />
                <span>
                  Contato <b>antigo</b> que voltar por um anúncio deste funil também muda para cá
                  <span className="block text-xs text-slate-500">O card vai para “Primeiro contato” deste funil. Vendas fechadas não mudam.</span>
                </span>
              </label>
            </div>
          )}
          {!funnel && (
            <p className="text-xs text-slate-500">
              O funil novo começa com as etapas Primeiro contato, Interessado, Lead quente e Vendas. Depois você cria as colunas que quiser.
              Para os leads entrarem nele sozinhos, ligue a categoria de produtos a este funil em Produtos.
            </p>
          )}
          {error && <p className="text-sm text-red-600">{error}</p>}
        </div>
        <div className="flex items-center justify-between border-t border-slate-100 px-5 py-4">
          {funnel && !funnel.isDefault ? (
            <button onClick={remove} className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 px-3 py-2 text-sm font-medium text-red-600 hover:bg-red-50">
              <Trash2 size={15} /> Apagar
            </button>
          ) : (
            <span />
          )}
          <button onClick={save} disabled={saving || !name.trim()} className="btn-primary rounded-lg px-4 py-2 text-sm font-semibold disabled:opacity-50">
            {saving ? "Salvando..." : "Salvar"}
          </button>
        </div>
      </div>
    </div>
  );
}

export function FunnelView({
  leads: allLeads,
  sellers,
  funnels,
  funnelId,
  onSelectFunnel,
  onFunnelsChanged,
  onLeadUpdated,
  onOpenConversation,
  canEdit,
  canManageColumns,
}: Props) {
  const [dragOver, setDragOver] = useState<string | null>(null);
  const [editing, setEditing] = useState<FunnelColumn | "new" | null>(null);
  const [editingFunnel, setEditingFunnel] = useState<FunnelWithColumns | "new" | null>(null);
  const current = funnels.find((f) => f.id === funnelId) || funnels.find((f) => f.isDefault) || funnels[0];
  const columns = current?.columns || [];
  const funnelLeads = allLeads.filter((l) => funnelOfLead(l, funnels)?.id === current?.id);
  const onColumnsChanged = (cols: FunnelColumn[]) => onFunnelsChanged(funnels.map((f) => (f.id === current?.id ? { ...f, columns: cols } : f)));

  // Busca e filtros
  const [q, setQ] = useState("");
  const [origem, setOrigem] = useState<"" | "anuncio" | "organico">("");
  const [sellerF, setSellerF] = useState("");
  const [onlyPending, setOnlyPending] = useState(false);
  // Computador: colunas recolhidas e lead aberto no painel lateral · Celular: etapa aberta
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [selId, setSelId] = useState<string | null>(null);
  const [mobileCol, setMobileCol] = useState<string | null>(null);
  useEffect(() => setCollapsed(readLS(`sdr-funnel-collapsed-${current?.id}`, {})), [current?.id]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && setSelId(null);
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);
  const toggleCol = (id: string, v?: boolean) =>
    setCollapsed((c) => {
      const n = { ...c, [id]: v ?? !c[id] };
      writeLS(`sdr-funnel-collapsed-${current?.id}`, n);
      return n;
    });

  const leads = useMemo(() => {
    const t = plain(q.trim());
    const digits = q.replace(/\D/g, "");
    return funnelLeads.filter((l) => {
      if (origem === "anuncio" && !l.adSource) return false;
      if (origem === "organico" && l.adSource) return false;
      if (sellerF === "none" ? !!l.seller : sellerF && l.seller?.id !== sellerF) return false;
      if (onlyPending && !((l.unread || 0) > 0 || l.lastMessage?.direction === "IN")) return false;
      if (!t) return true;
      if (digits.length >= 4 && (l.phone || "").includes(digits)) return true;
      const hay = plain([leadDisplayName(l), l.phone, l.city, l.product?.name, l.interest, l.adSource?.title, l.seller?.name, ...l.tags.map((x) => x.name)].filter(Boolean).join(" "));
      return t.split(/\s+/).every((w) => hay.includes(w));
    });
  }, [funnelLeads, q, origem, sellerF, onlyPending]);
  const filtering = !!(q.trim() || origem || sellerF || onlyPending);
  const fromAds = funnelLeads.filter((l) => l.adSource).length;
  const pending = funnelLeads.filter((l) => (l.unread || 0) > 0 || l.lastMessage?.direction === "IN").length;
  const byCol = (colId: string) => leads.filter((l) => columnOfLead(l, columns)?.id === colId);
  const sel = selId ? allLeads.find((l) => l.id === selId) || null : null;
  const mCol = columns.find((c) => c.id === mobileCol) || columns[0];

  const move = async (index: number, dir: -1 | 1) => {
    const ids = columns.map((c) => c.id);
    const j = index + dir;
    if (j < 0 || j >= ids.length) return;
    [ids[index], ids[j]] = [ids[j], ids[index]];
    try {
      onColumnsChanged(await api("/api/sdr/columns/reorder", "POST", { ids, funnelId: current?.id }));
    } catch {}
  };

  const patchLead = async (leadId: string, fields: Record<string, unknown>) => {
    await fetch(`/api/sdr/leads/${leadId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(fields) });
    onLeadUpdated();
  };

  const countIn = (f: FunnelWithColumns) => allLeads.filter((l) => funnelOfLead(l, funnels)?.id === f.id).length;
  const dropProps = (colId: string) => ({
    onDragOver: (e: React.DragEvent) => {
      if (!canEdit) return;
      e.preventDefault();
      setDragOver(colId);
    },
    onDragLeave: () => setDragOver(null),
    onDrop: (e: React.DragEvent) => {
      setDragOver(null);
      const leadId = e.dataTransfer.getData("text/lead-id");
      if (leadId) patchLead(leadId, { columnId: colId });
    },
  });

  const Signals = ({ lead, small }: { lead: Lead; small?: boolean }) => (
    <>
      {(lead.unread || 0) > 0 && (
        <span className="grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-emerald-500 px-1.5 text-[11px] font-bold text-white" title={`${lead.unread} mensagem(ns) não lida(s)`}>
          {(lead.unread || 0) > 99 ? "99+" : lead.unread}
        </span>
      )}
      {!(lead.unread || 0) && lead.lastMessage?.direction === "IN" && <span className="h-2 w-2 shrink-0 rounded-full bg-amber-400" title="Aguardando resposta: a última mensagem é do cliente" />}
      {lead.score !== null && (
        <span className={`shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-bold ${lead.score >= 70 ? "bg-emerald-50 text-emerald-700" : lead.score >= 40 ? "bg-amber-50 text-amber-700" : "bg-slate-100 text-slate-500"}`} title="Nota de qualificação da IA">
          {lead.score}
        </span>
      )}
      {small && lead.adSource && (
        <span className="shrink-0 rounded-md bg-amber-50 px-1 py-0.5 text-amber-700" title={lead.adSource.title || "Veio de anúncio"}>
          <Megaphone size={11} />
        </span>
      )}
    </>
  );

  const Toolbar = (
    <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-white px-3 py-2 md:px-6">
      <label className="flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-slate-200 px-2.5 py-1.5 text-slate-400 focus-within:border-[var(--accent)] md:max-w-xs">
        <Search size={15} />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar nome, telefone, produto, anúncio..." className="w-full min-w-0 bg-transparent text-sm text-slate-700 outline-none" />
        {q && (
          <button onClick={() => setQ("")} className="text-slate-400 hover:text-slate-600" aria-label="Limpar busca">
            <X size={14} />
          </button>
        )}
      </label>
      <div className="flex rounded-lg border border-slate-200 p-0.5 text-xs font-semibold">
        {([["", "Todos"], ["anuncio", `📣 ${fromAds}`], ["organico", "Orgânico"]] as const).map(([v, l]) => (
          <button key={v} onClick={() => setOrigem(v)} className={`rounded-md px-2.5 py-1 ${origem === v ? "bg-[var(--accent)] text-white" : "text-slate-500 hover:bg-slate-50"}`} title={v === "anuncio" ? "Só leads que vieram de anúncio" : undefined}>
            {l}
          </button>
        ))}
      </div>
      <button
        onClick={() => setOnlyPending((v) => !v)}
        className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${onlyPending ? "border-amber-300 bg-amber-50 text-amber-700" : "border-slate-200 text-slate-500 hover:bg-slate-50"}`}
        title="Só conversas com mensagem do cliente sem resposta"
      >
        <span className="h-2 w-2 rounded-full bg-amber-400" /> Aguardando ({pending})
      </button>
      <select value={sellerF} onChange={(e) => setSellerF(e.target.value)} className="hidden rounded-lg border border-slate-200 px-2 py-1.5 text-xs text-slate-600 md:block">
        <option value="">Todos os vendedores</option>
        <option value="none">Sem vendedor</option>
        {sellers.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </select>
      {filtering && <span className="text-xs text-slate-500">{leads.length} de {funnelLeads.length}</span>}
    </div>
  );

  return (
    <div className="flex h-full flex-col bg-slate-50">
      {(funnels.length > 1 || canManageColumns) && (
        <div className="flex items-center gap-2 overflow-x-auto border-b border-slate-200 bg-white px-3 py-2 md:px-6">
          {funnels.map((f) => (
            <span
              key={f.id}
              className={`group/f inline-flex shrink-0 items-center rounded-full border text-sm font-medium transition ${
                f.id === current?.id ? "border-[var(--accent)] bg-[var(--accent)] text-white" : "border-slate-200 text-slate-600 hover:bg-slate-50"
              }`}
            >
              <button onClick={() => (onSelectFunnel(f.id), setSelId(null), setMobileCol(null))} className="py-1.5 pl-3.5 pr-2">
                {f.name} <span className="opacity-70">({countIn(f)})</span>
              </button>
              {canManageColumns && (
                <button onClick={() => setEditingFunnel(f)} className="rounded-full py-1.5 pr-2.5 opacity-60 hover:opacity-100" title="Editar funil (vendedores, palavras-chave e anúncios)">
                  <Pencil size={12} />
                </button>
              )}
            </span>
          ))}
          {canManageColumns && (
            <button
              onClick={() => setEditingFunnel("new")}
              className="inline-flex shrink-0 items-center gap-1 rounded-full border border-dashed border-slate-300 px-3.5 py-1.5 text-sm font-medium text-slate-500 hover:border-[var(--accent)] hover:text-[var(--accent)]"
            >
              <Plus size={14} /> Novo funil
            </button>
          )}
        </div>
      )}
      {Toolbar}

      {/* ---------- Celular: uma etapa por vez, cards compactos ---------- */}
      <div className="flex min-h-0 flex-1 flex-col md:hidden">
        <div className="flex gap-1.5 overflow-x-auto px-3 py-2">
          {columns.map((c) => (
            <button
              key={c.id}
              onClick={() => setMobileCol(c.id)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold ${c.id === mCol?.id ? "bg-[var(--accent)] text-white" : "bg-slate-200/70 text-slate-600"}`}
            >
              <span className={`h-2 w-2 rounded-full ${columnDot(c)}`} />
              {c.name} {byCol(c.id).length}
            </button>
          ))}
        </div>
        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-3 pb-4">
          {mCol &&
            byCol(mCol.id).map((lead) => (
              <div key={lead.id} className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 shadow-sm active:bg-slate-50" onClick={() => onOpenConversation(lead.id)}>
                <div className="flex items-center gap-2">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--accent)]/10 text-xs font-bold text-[var(--accent)]">{leadDisplayName(lead).charAt(0).toUpperCase()}</span>
                  <span className={`min-w-0 flex-1 truncate text-sm text-slate-800 ${(lead.unread || 0) > 0 ? "font-bold" : "font-semibold"}`}>{leadDisplayName(lead)}</span>
                  <Signals lead={lead} />
                  {canEdit && (
                    <select
                      value={mCol.id}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => patchLead(lead.id, { columnId: e.target.value })}
                      className="w-7 shrink-0 appearance-none rounded-md border border-slate-200 bg-white py-0.5 text-center text-xs text-slate-500"
                      title="Mover de etapa"
                      aria-label="Mover de etapa"
                    >
                      {columns.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.id === mCol.id ? "⋯" : `→ ${c.name}`}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
                <div className="mt-1 flex items-center gap-2 pl-9 text-[11px]">
                  {lead.adSource ? (
                    <span className="inline-flex min-w-0 items-center gap-1 truncate rounded-md bg-amber-50 px-1.5 py-0.5 font-semibold text-amber-700">
                      <Megaphone size={11} className="shrink-0" /> <span className="truncate">{lead.adSource.title || "Anúncio"}</span>
                    </span>
                  ) : lead.product ? (
                    <span className="truncate font-semibold text-[var(--accent)]">{lead.product.name}</span>
                  ) : lead.city ? (
                    <span className="truncate text-slate-500">{lead.city}</span>
                  ) : null}
                  <span className="ml-auto shrink-0 text-slate-400">{lead.seller ? lead.seller.name.split(" ")[0] : lead.aiPaused ? "" : "🤖 IA"} {ago(lead.conversation?.lastMessageAt)}</span>
                </div>
              </div>
            ))}
          {mCol && !byCol(mCol.id).length && <p className="rounded-xl border-2 border-dashed border-slate-200 py-8 text-center text-xs text-slate-400">{filtering ? "Nenhum card com esse filtro" : "Nenhum lead nesta etapa"}</p>}
        </div>
      </div>

      {/* ---------- Computador: cards mínimos + painel de detalhes ---------- */}
      <div className="hidden min-h-0 flex-1 md:flex">
        <div className="flex min-h-0 min-w-0 flex-1 gap-3 overflow-x-auto p-4">
          {columns.map((column, index) => {
            const columnLeads = byCol(column.id);
            const total = columnLeads.reduce((sum, l) => sum + (l.dealValue || 0), 0);
            if (collapsed[column.id])
              return (
                <button
                  key={column.id}
                  onClick={() => toggleCol(column.id, false)}
                  {...dropProps(column.id)}
                  title={`Abrir ${column.name}`}
                  className={`flex w-11 min-w-11 flex-col items-center gap-3 rounded-2xl border py-4 transition hover:bg-white ${dragOver === column.id ? "border-[var(--accent)] bg-[var(--accent)]/5" : "border-slate-200 bg-slate-100/70"}`}
                >
                  <span className={`h-2.5 w-2.5 rounded-full ${columnDot(column)}`} />
                  <span className="rounded-full bg-white px-1.5 py-0.5 text-xs font-bold text-slate-700">{columnLeads.length}</span>
                  <span className="text-sm font-semibold text-slate-700 [writing-mode:vertical-rl]">{column.name}</span>
                </button>
              );
            return (
              <div
                key={column.id}
                {...dropProps(column.id)}
                className={`group/col flex w-[230px] min-w-[230px] flex-col rounded-2xl border bg-slate-100/70 transition ${dragOver === column.id ? "border-[var(--accent)] bg-[var(--accent)]/5" : "border-slate-200"}`}
              >
                <div className="px-3 pb-2 pt-3">
                  <div className="flex items-center justify-between gap-1">
                    <span className="flex min-w-0 items-center gap-2 text-sm font-semibold text-slate-800">
                      <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${columnDot(column)}`} />
                      <span className="truncate">{column.name}</span>
                      {column.aiRule && (
                        <span title={`A IA coloca aqui: ${column.aiRule}`} className="text-violet-500">
                          <Sparkles size={12} />
                        </span>
                      )}
                    </span>
                    <span className="flex shrink-0 items-center">
                      {canManageColumns && (
                        <span className="hidden items-center group-hover/col:flex">
                          <button onClick={() => move(index, -1)} disabled={index === 0} className="rounded p-0.5 text-slate-400 hover:bg-white hover:text-slate-700 disabled:opacity-30" title="Mover coluna para a esquerda">
                            <ChevronLeft size={14} />
                          </button>
                          <button onClick={() => move(index, 1)} disabled={index === columns.length - 1} className="rounded p-0.5 text-slate-400 hover:bg-white hover:text-slate-700 disabled:opacity-30" title="Mover coluna para a direita">
                            <ChevronRight size={14} />
                          </button>
                          <button onClick={() => setEditing(column)} className="rounded p-0.5 text-slate-400 hover:bg-white hover:text-slate-700" title="Editar coluna">
                            <Pencil size={13} />
                          </button>
                        </span>
                      )}
                      <span className="rounded-full bg-white px-2 py-0.5 text-xs font-semibold text-slate-600">{columnLeads.length}</span>
                      <button onClick={() => toggleCol(column.id, true)} className="rounded p-0.5 text-slate-400 hover:bg-white hover:text-slate-700" title="Recolher coluna">
                        <ChevronsLeftRight size={13} />
                      </button>
                    </span>
                  </div>
                  {total > 0 && <p className="mt-0.5 text-[11px] text-slate-500">{currency(total)}</p>}
                </div>
                <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto px-2 pb-2">
                  {columnLeads.map((lead) => (
                    <div
                      key={lead.id}
                      draggable={canEdit}
                      onDragStart={(e) => e.dataTransfer.setData("text/lead-id", lead.id)}
                      onClick={() => setSelId(lead.id)}
                      onDoubleClick={() => onOpenConversation(lead.id)}
                      title={[leadDisplayName(lead), lead.adSource?.title ? `📣 ${lead.adSource.title}` : "", ago(lead.conversation?.lastMessageAt)].filter(Boolean).join(" · ")}
                      className={`flex cursor-pointer items-center gap-2 rounded-lg border bg-white px-2.5 py-2 text-sm shadow-sm transition hover:shadow ${selId === lead.id ? "border-[var(--accent)] ring-2 ring-[var(--accent)]/20" : "border-slate-200"}`}
                    >
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--accent)]/10 text-[11px] font-bold text-[var(--accent)]">{leadDisplayName(lead).charAt(0).toUpperCase()}</span>
                      <span className={`min-w-0 flex-1 truncate text-slate-800 ${(lead.unread || 0) > 0 ? "font-bold" : "font-medium"}`}>{leadDisplayName(lead)}</span>
                      <Signals lead={lead} small />
                    </div>
                  ))}
                  {columnLeads.length === 0 && <p className="rounded-lg border-2 border-dashed border-slate-200 py-6 text-center text-xs text-slate-400">{filtering ? "Nenhum card com esse filtro" : "Arraste um lead para cá"}</p>}
                </div>
              </div>
            );
          })}
          {canManageColumns && (
            <button
              onClick={() => setEditing("new")}
              className="flex w-[150px] min-w-[150px] flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-300 text-sm font-medium text-slate-500 transition hover:border-[var(--accent)] hover:text-[var(--accent)]"
            >
              <Plus size={20} /> Nova coluna
            </button>
          )}
        </div>

        {sel && (
          <aside className="flex w-[340px] min-w-[340px] flex-col gap-3 overflow-y-auto border-l border-slate-200 bg-white p-4 text-sm">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--accent)]/10 font-bold text-[var(--accent)]">{leadDisplayName(sel).charAt(0).toUpperCase()}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-base font-bold text-slate-900">{leadDisplayName(sel)}</p>
                <p className="truncate text-xs text-slate-500">{[sel.phone, sel.city].filter(Boolean).join(" · ")}</p>
              </div>
              {sel.score !== null && <span className="rounded-md bg-emerald-50 px-1.5 py-0.5 text-xs font-bold text-emerald-700">{sel.score}</span>}
              <button onClick={() => setSelId(null)} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100" title="Fechar (Esc)">
                <X size={16} />
              </button>
            </div>
            <div className="flex gap-2">
              <button onClick={() => onOpenConversation(sel.id)} className="btn-primary inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold">
                <MessageSquare size={15} /> Abrir conversa
              </button>
              {canEdit && (
                <select value={columnOfLead(sel, columns)?.id || ""} onChange={(e) => patchLead(sel.id, { columnId: e.target.value })} className="flex-1 rounded-lg border border-slate-200 px-2 py-2 text-sm text-slate-700" title="Mover de etapa">
                  {columns.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              )}
            </div>
            <section className="rounded-xl border border-slate-200 p-3">
              <h5 className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--accent)]">Origem</h5>
              {sel.adSource ? (
                <>
                  <span className="inline-flex max-w-full items-center gap-1 rounded-md bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-700">
                    <Megaphone size={12} className="shrink-0" /> <span className="truncate">{sel.adSource.title || "Anúncio"}</span>
                  </span>
                  <p className="mt-1 text-xs text-slate-500">
                    {[sel.adSource.channel === "WHATSAPP" ? "WhatsApp" : sel.adSource.channel === "INSTAGRAM" ? "Instagram" : sel.adSource.channel === "MESSENGER" ? "Facebook" : sel.adSource.channel, sel.adSource.adId ? `ID ${sel.adSource.adId}` : "", ago(sel.adSource.at)].filter(Boolean).join(" · ")}
                  </p>
                  {sel.adSource.body && <p className="mt-1 line-clamp-2 text-xs text-slate-500">{sel.adSource.body}</p>}
                </>
              ) : (
                <p className="text-xs text-slate-500">Orgânico (não veio de anúncio)</p>
              )}
            </section>
            {(sel.aiSummary || sel.interest) && (
              <section className="rounded-xl border border-slate-200 p-3">
                <h5 className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--accent)]">Resumo da IA</h5>
                <p className="whitespace-pre-line text-slate-700">{sel.aiSummary || sel.interest}</p>
              </section>
            )}
            <section className="rounded-xl border border-slate-200 p-3">
              <h5 className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--accent)]">Dados</h5>
              <div className="grid grid-cols-[92px_1fr] gap-x-2 gap-y-1.5 text-[13px]">
                <span className="text-slate-500">Vendedor</span>
                <select disabled={!canEdit} value={sel.seller?.id || ""} onChange={(e) => patchLead(sel.id, { sellerId: e.target.value || null })} className="min-w-0 rounded-md border border-slate-200 px-1.5 py-0.5 text-[13px] text-slate-700">
                  <option value="">{sel.aiPaused ? "Sem vendedor" : "🤖 IA atendendo"}</option>
                  {sellers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
                {sel.product && (
                  <>
                    <span className="text-slate-500">Produto</span>
                    <b className="truncate font-semibold text-slate-800">{sel.product.name}</b>
                  </>
                )}
                {sel.city && (
                  <>
                    <span className="text-slate-500">Cidade</span>
                    <b className="font-semibold text-slate-800">{sel.city}</b>
                  </>
                )}
                {!!sel.dealValue && (
                  <>
                    <span className="text-slate-500">Valor</span>
                    <b className="font-semibold text-slate-800">{currency(sel.dealValue)}</b>
                  </>
                )}
                <span className="text-slate-500">Última msg</span>
                <b className="font-semibold text-slate-800">
                  {ago(sel.conversation?.lastMessageAt) || "—"}
                  {sel.lastMessage?.direction === "IN" ? " (cliente)" : ""}
                </b>
                {sel.lastAction && (
                  <>
                    <span className="text-slate-500">Ação da IA</span>
                    <b className="font-semibold text-violet-700">⚡ {sel.lastAction}</b>
                  </>
                )}
              </div>
            </section>
            {sel.tags.length > 0 && (
              <section className="rounded-xl border border-slate-200 p-3">
                <h5 className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--accent)]">Etiquetas</h5>
                <div className="flex flex-wrap gap-1.5">
                  {sel.tags.map((t) => (
                    <span key={t.id} className="inline-flex items-center gap-1 rounded-full border border-slate-200 px-2 py-0.5 text-xs text-slate-600">
                      <span className={`h-2 w-2 rounded-full ${TAG_DOT_CLASSES[t.color] || "bg-slate-400"}`} /> {t.name}
                    </span>
                  ))}
                </div>
              </section>
            )}
            {sel.note && (
              <section className="rounded-xl border border-slate-200 p-3">
                <h5 className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--accent)]">Observação</h5>
                <p className="whitespace-pre-line text-slate-600">{sel.note}</p>
              </section>
            )}
          </aside>
        )}
      </div>

      {editingFunnel && (
        <FunnelEditor
          sellers={sellers}
          funnel={editingFunnel === "new" ? null : editingFunnel}
          onClose={() => setEditingFunnel(null)}
          onSaved={(list) => {
            const added = editingFunnel === "new" ? list.find((f) => !funnels.some((o) => o.id === f.id)) : null;
            onFunnelsChanged(list);
            if (added) onSelectFunnel(added.id);
          }}
        />
      )}
      {editing && <ColumnEditor funnelId={current?.id || null} column={editing === "new" ? null : editing} onClose={() => setEditing(null)} onSaved={onColumnsChanged} />}
    </div>
  );
}
