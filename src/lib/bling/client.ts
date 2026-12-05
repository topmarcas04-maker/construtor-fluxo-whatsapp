/**
 * Integração com a API v3 do Bling (OAuth 2.0).
 *
 * Configure no serviço do SITE (Railway):
 *   BLING_CLIENT_ID, BLING_CLIENT_SECRET  → do aplicativo criado em developer.bling.com.br
 *   BLING_REDIRECT_URI (opcional)          → padrão: https://<seu-dominio>/api/bling/callback
 * A URL de callback cadastrada no aplicativo do Bling precisa ser exatamente a mesma.
 */
import { sql } from "drizzle-orm";
import { db } from "@/db/client";

const API = "https://api.bling.com.br/Api/v3";
export const BLING_AUTHORIZE_URL = "https://www.bling.com.br/Api/v3/oauth/authorize";

export function blingConfigured() {
  return Boolean(process.env.BLING_CLIENT_ID && process.env.BLING_CLIENT_SECRET);
}

export function redirectUri(origin: string) {
  return process.env.BLING_REDIRECT_URI || `${origin}/api/bling/callback`;
}

function basicAuth() {
  return "Basic " + Buffer.from(`${process.env.BLING_CLIENT_ID}:${process.env.BLING_CLIENT_SECRET}`).toString("base64");
}

interface TokenResponse {
  access_token: string;
  refresh_token: string;
  expires_in: number;
}

async function tokenRequest(params: Record<string, string>): Promise<TokenResponse> {
  const res = await fetch(`${API}/oauth/token`, {
    method: "POST",
    headers: { Authorization: basicAuth(), "Content-Type": "application/x-www-form-urlencoded", Accept: "1.0" },
    body: new URLSearchParams(params).toString(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error?.description || data?.error_description || `Bling recusou (${res.status})`);
  return data as TokenResponse;
}

async function saveTokens(accountId: string, t: TokenResponse, extra?: { company?: string | null; by?: string | null }) {
  const expires = new Date(Date.now() + (t.expires_in - 120) * 1000).toISOString();
  await db.execute(sql`
    INSERT INTO bling_connections (account_id, access_token, refresh_token, expires_at, company_name, connected_by, updated_at)
    VALUES (${accountId}, ${t.access_token}, ${t.refresh_token}, ${expires}, ${extra?.company ?? null}, ${extra?.by ?? null}, now())
    ON CONFLICT (account_id) DO UPDATE SET access_token = EXCLUDED.access_token, refresh_token = EXCLUDED.refresh_token,
      expires_at = EXCLUDED.expires_at, updated_at = now(),
      company_name = COALESCE(EXCLUDED.company_name, bling_connections.company_name),
      connected_by = COALESCE(EXCLUDED.connected_by, bling_connections.connected_by)`);
}

export async function exchangeCode(accountId: string, code: string, origin: string, by: string) {
  const t = await tokenRequest({ grant_type: "authorization_code", code, redirect_uri: redirectUri(origin) });
  await saveTokens(accountId, t, { by });
  try {
    const me = await blingFetch(accountId, "/empresas/me/dados-basicos");
    await db.execute(sql`UPDATE bling_connections SET company_name = ${me?.data?.nome ?? null} WHERE account_id = ${accountId}`);
  } catch {
    /* nome da empresa é só informativo */
  }
}

export async function getConnection(accountId: string) {
  const r = await db.execute(sql`SELECT * FROM bling_connections WHERE account_id = ${accountId}`);
  return (r.rows[0] as Record<string, unknown> | undefined) || null;
}

async function accessToken(accountId: string) {
  const c = await getConnection(accountId);
  if (!c) throw new Error("Bling não conectado");
  if (new Date(c.expires_at as string).getTime() > Date.now()) return c.access_token as string;
  const t = await tokenRequest({ grant_type: "refresh_token", refresh_token: c.refresh_token as string });
  await saveTokens(accountId, t);
  return t.access_token;
}

/** Chamada autenticada à API do Bling (renova o token sozinho). Respeita o limite de 3 req/s. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function blingFetch(accountId: string, path: string, init?: RequestInit): Promise<any> {
  const token = await accessToken(accountId);
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(`${API}${path}`, {
      ...init,
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json", "Content-Type": "application/json", ...(init?.headers || {}) },
    });
    if (res.status === 429) {
      await new Promise((r) => setTimeout(r, 1200));
      continue;
    }
    const text = await res.text();
    const data = text ? JSON.parse(text) : {};
    if (!res.ok) throw new Error(data?.error?.description || data?.error?.message || `Erro do Bling (${res.status})`);
    return data;
  }
  throw new Error("Bling ocupado, tente novamente em instantes");
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Puxa todos os produtos ativos do Bling e grava em fin_products. Custo editado manualmente é preservado. */
export async function syncProducts(accountId: string) {
  let page = 1;
  let total = 0;
  const seen: number[] = [];
  for (;;) {
    const data = await blingFetch(accountId, `/produtos?pagina=${page}&limite=100&criterio=2`);
    const list = (data?.data || []) as { id: number; nome: string; codigo?: string; preco?: number; precoCusto?: number }[];
    for (const p of list) {
      seen.push(p.id);
      const cost = Number(p.precoCusto || 0);
      await db.execute(sql`
        INSERT INTO fin_products (account_id, bling_id, name, sku, price, bling_cost, cost, cost_source, synced_at, active)
        VALUES (${accountId}, ${p.id}, ${p.nome}, ${p.codigo || null}, ${Number(p.preco || 0)}, ${cost}, ${cost}, 'BLING', now(), true)
        ON CONFLICT (account_id, bling_id) DO UPDATE SET
          name = EXCLUDED.name, sku = EXCLUDED.sku, price = EXCLUDED.price, bling_cost = EXCLUDED.bling_cost,
          cost = CASE WHEN fin_products.cost_source = 'MANUAL' THEN fin_products.cost ELSE EXCLUDED.bling_cost END,
          synced_at = now(), active = true`);
      total++;
    }
    if (list.length < 100) break;
    page++;
    await sleep(350);
  }
  if (seen.length) {
    await db.execute(sql`UPDATE fin_products SET active = false WHERE account_id = ${accountId}
      AND NOT (bling_id = ANY(${`{${seen.join(",")}}`}::bigint[]))`);
  }
  return total;
}

/** Envia o custo corrigido para o fornecedor padrão do produto no Bling. Retorna um texto de status. */
export async function pushCostToBling(accountId: string, blingId: number, cost: number) {
  const data = await blingFetch(accountId, `/produtos/fornecedores?idProduto=${blingId}`);
  const links = (data?.data || []) as { id: number; padrao?: boolean }[];
  const link = links.find((l) => l.padrao) || links[0];
  if (!link) return "Produto sem fornecedor no Bling: custo salvo só no SDR";
  const full = await blingFetch(accountId, `/produtos/fornecedores/${link.id}`);
  const body = { ...(full?.data || {}), precoCusto: cost };
  await blingFetch(accountId, `/produtos/fornecedores/${link.id}`, { method: "PUT", body: JSON.stringify(body) });
  return "Atualizado no Bling";
}
