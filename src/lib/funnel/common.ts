/** Colunas do funil — parte usada também no navegador (sem dependências). */

export const SYSTEM_KINDS = ["FIRST_CONTACT", "SECOND_CONTACT", "HOT_LEAD", "SALE"] as const;
export type SystemKind = (typeof SYSTEM_KINDS)[number];

export const COLUMN_COLORS = ["slate", "blue", "violet", "amber", "orange", "emerald", "rose", "cyan"] as const;

/** Colunas de um funil novo (só as fixas) */
export const NEW_FUNNEL_COLUMNS: { kind: string; name: string }[] = [
  { kind: "FIRST_CONTACT", name: "Primeiro contato" },
  { kind: "SECOND_CONTACT", name: "Interessado" },
  { kind: "HOT_LEAD", name: "Lead quente" },
  { kind: "SALE", name: "Vendas" },
];

export interface Funnel {
  id: string;
  name: string;
  isDefault: boolean;
  sort: number;
  /** Vendedores que atendem este funil (vazio = todos) */
  sellerIds: string[];
  /** Palavras-chave da 1ª mensagem (ex.: mensagem pronta do anúncio): o lead novo já entra aqui */
  keywords?: string[];
  /** Anúncios que mandam o lead para este funil */
  adRule?: FunnelAdRule | null;
}

export interface FunnelAdRule {
  /** Todo lead que chegar por qualquer anúncio (Facebook, Instagram ou WhatsApp) */
  anyAd?: boolean;
  /** IDs dos anúncios do Meta (Gerenciador de Anúncios) */
  adIds?: string[];
  /** Contato antigo que voltar por um anúncio deste funil também muda para cá */
  moveExisting?: boolean;
}

export function normalizeFunnelAdRule(v: unknown): FunnelAdRule {
  const r = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const ids = Array.isArray(r.adIds) ? r.adIds : typeof r.adIds === "string" ? String(r.adIds).split(/[\s,;]+/) : [];
  return {
    anyAd: r.anyAd === true,
    adIds: [...new Set(ids.map((x) => String(x).replace(/\D/g, "")).filter((x) => x.length >= 6))].slice(0, 50),
    moveExisting: r.moveExisting === true,
  };
}

/**
 * Funil de uma mensagem que chegou: 1º ID do anúncio · 2º palavra-chave (mensagem, título ou texto do anúncio) · 3º "qualquer anúncio".
 * O funil principal nunca é escolhido aqui (ele já é o padrão).
 */
export function funnelForMessage<T extends { isDefault: boolean; name: string; keywords?: string[] | null; adRule?: FunnelAdRule | null }>(
  list: T[],
  text: string,
  ad: { adId?: string | null; title?: string | null; body?: string | null } | null
): { funnel: T; reason: string; byAd: boolean } | null {
  const own = list.filter((f) => !f.isDefault);
  const adId = ad?.adId ? String(ad.adId) : "";
  if (adId) {
    const f = own.find((x) => (x.adRule?.adIds || []).includes(adId));
    if (f) return { funnel: f, reason: "anúncio", byAd: true };
  }
  const kw = funnelByKeyword(own, [text, ad?.title, ad?.body].filter(Boolean).join(" \n "));
  if (kw) return { funnel: kw, reason: "palavra-chave", byAd: !!ad };
  if (ad) {
    const f = own.find((x) => x.adRule?.anyAd);
    if (f) return { funnel: f, reason: "anúncio", byAd: true };
  }
  return null;
}

/** Limpa a lista de palavras-chave do funil (sem repetidas, até 20) */
export function normalizeFunnelKeywords(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return [...new Set(v.map((x) => String(x).trim()).filter((x) => x && x.length <= 80))].slice(0, 20);
}

const plainText = (s: string) => (s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

/** Funil cuja palavra-chave aparece no texto (a palavra-chave mais longa ganha) */
export function funnelByKeyword<T extends { keywords?: string[] | null }>(list: T[], text: string): T | null {
  const t = plainText(text);
  if (!t) return null;
  let best: { f: T; len: number } | null = null;
  for (const f of list) {
    for (const k of f.keywords || []) {
      const pk = plainText(k);
      if (pk && t.includes(pk) && (!best || pk.length > best.len)) best = { f, len: pk.length };
    }
  }
  return best ? best.f : null;
}

export interface FunnelWithColumns extends Funnel {
  columns: FunnelColumn[];
}

/** Funil do lead (o padrão quando não tem) */
export function funnelOfLead<T extends { id: string; isDefault: boolean }>(lead: { funnelId?: string | null }, funnels: T[]) {
  return funnels.find((f) => f.id === lead.funnelId) || funnels.find((f) => f.isDefault) || funnels[0];
}

export const DEFAULT_COLUMNS: { kind: string; name: string; aiRule?: string; color?: string }[] = [
  { kind: "FIRST_CONTACT", name: "Primeiro contato" },
  { kind: "SECOND_CONTACT", name: "Segundo contato" },
  { kind: "HOT_LEAD", name: "Lead quente" },
  {
    kind: "CUSTOM",
    name: "Ligação",
    color: "blue",
    aiRule: "O cliente pediu para receber uma ligação ou quer que alguém ligue para ele.",
  },
  { kind: "SALE", name: "Vendas" },
];

export interface FunnelColumn {
  id: string;
  funnelId?: string | null;
  name: string;
  kind: string;
  aiRule: string | null;
  color: string | null;
  sort: number;
}

const LEGACY: Record<string, SystemKind> = {
  PROSPECT: "FIRST_CONTACT",
  QUALIFIED: "SECOND_CONTACT",
  NEGOTIATING: "HOT_LEAD",
  CLOSED_WON: "SALE",
  CLOSED_LOST: "SALE",
};

export function normalizeStage(stage: string): SystemKind {
  return (SYSTEM_KINDS as readonly string[]).includes(stage) ? (stage as SystemKind) : LEGACY[stage] || "FIRST_CONTACT";
}

/** Em qual coluna o lead aparece */
export function columnOfLead<T extends { id: string; kind: string }>(
  lead: { stage: string; columnId?: string | null },
  columns: T[]
): T | undefined {
  if (lead.columnId) {
    const c = columns.find((x) => x.id === lead.columnId);
    if (c) return c;
  }
  const st = normalizeStage(lead.stage);
  return columns.find((c) => c.kind === st) || columns[0];
}
