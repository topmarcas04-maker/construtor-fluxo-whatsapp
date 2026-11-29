export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db/client";
import { funnels, leads, productCategories, sellers } from "@/db/schema";
import { requireUser } from "@/lib/auth/server";
import { funnelsWithColumns, normalizeFunnelAdRule, normalizeFunnelKeywords, type FunnelAdRule } from "@/lib/funnel/shared";
import { canManageColumns } from "@/lib/funnel/validate";

async function guard(id: string) {
  const auth = await requireUser("leads");
  if (auth.error) return { error: auth.error } as const;
  if (!canManageColumns(auth.user)) {
    return { error: NextResponse.json({ error: "Só o administrador pode mudar os funis." }, { status: 403 }) } as const;
  }
  const row = await db.query.funnels.findFirst({ where: and(eq(funnels.id, id), eq(funnels.accountId, auth.accountId)) });
  if (!row) return { error: NextResponse.json({ error: "Funil não encontrado" }, { status: 404 }) } as const;
  return { auth, row } as const;
}

/** PATCH { name?, sellerIds?, keywords?, adRule? } — renomear, escolher os vendedores, as palavras-chave e os anúncios do funil */
export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const g = await guard(id);
  if ("error" in g) return g.error;
  const body = await req.json().catch(() => ({}));
  const set: { name?: string; sellerIds?: string[]; keywords?: string[]; adRule?: FunnelAdRule } = {};
  if (body.name !== undefined) {
    const name = String(body.name || "").trim().slice(0, 80);
    if (!name) return NextResponse.json({ error: "Dê um nome para o funil" }, { status: 400 });
    set.name = name;
  }
  if (Array.isArray(body.sellerIds)) {
    const ids = [...new Set(body.sellerIds.map(String))] as string[];
    const own = ids.length
      ? await db.select({ id: sellers.id }).from(sellers).where(and(eq(sellers.accountId, g.auth.accountId), inArray(sellers.id, ids)))
      : [];
    set.sellerIds = own.map((x) => x.id);
  }
  if (Array.isArray(body.keywords)) set.keywords = normalizeFunnelKeywords(body.keywords);
  if (body.adRule !== undefined) {
    set.adRule = normalizeFunnelAdRule(body.adRule);
    // Só um funil pode ficar com "qualquer anúncio"
    if (set.adRule.anyAd) {
      const others = await db.query.funnels.findMany({ where: eq(funnels.accountId, g.auth.accountId) });
      for (const o of others) if (o.id !== id && (o.adRule as FunnelAdRule | null)?.anyAd) await db.update(funnels).set({ adRule: { ...(o.adRule as FunnelAdRule), anyAd: false } }).where(eq(funnels.id, o.id));
    }
  }
  if (Object.keys(set).length) await db.update(funnels).set(set).where(eq(funnels.id, id));
  return NextResponse.json(await funnelsWithColumns(db, g.auth.accountId));
}

/** DELETE — os leads voltam para o funil principal (mantêm a etapa); as categorias deixam de apontar para ele */
export async function DELETE(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const g = await guard(id);
  if ("error" in g) return g.error;
  if (g.row.isDefault) return NextResponse.json({ error: "O funil principal não pode ser apagado." }, { status: 400 });
  await db.update(leads).set({ funnelId: null, columnId: null }).where(eq(leads.funnelId, id));
  await db.update(productCategories).set({ funnelId: null }).where(eq(productCategories.funnelId, id));
  await db.delete(funnels).where(eq(funnels.id, id));
  return NextResponse.json(await funnelsWithColumns(db, g.auth.accountId));
}
