import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/server";

/** Financeiro: precisa do menu "financeiro" e ser administrador (Master/Admin). Vendedor nunca vê custo. */
export async function requireFinanceAdmin() {
  const auth = await requireUser("financeiro");
  if (auth.error) return auth;
  if (!auth.user.canManage || auth.user.viewingAs) {
    return { error: NextResponse.json({ error: "Somente administradores acessam o Financeiro." }, { status: 403 }) };
  }
  return auth;
}

export function originOf(req: Request) {
  const h = req.headers;
  const host = h.get("x-forwarded-host") || h.get("host");
  const proto = h.get("x-forwarded-proto") || "https";
  return host ? `${proto}://${host}` : new URL(req.url).origin;
}
