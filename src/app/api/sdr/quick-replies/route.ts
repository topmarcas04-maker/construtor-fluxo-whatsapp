export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db/client";
import { driveFiles, quickReplies } from "@/db/schema";
import { requireUser } from "@/lib/auth/server";

export async function GET() {
  const auth = await requireUser(["leads", "configuracoes"]);
  if (auth.error) return auth.error;
  const all = await db.query.quickReplies.findMany({
    where: eq(quickReplies.accountId, auth.accountId),
    orderBy: (q, { asc }) => asc(q.shortcut),
  });
  return NextResponse.json(all);
}

export async function POST(req: NextRequest) {
  const auth = await requireUser("configuracoes");
  if (auth.error) return auth.error;
  const { shortcut, message, driveFileId } = await req.json().catch(() => ({}));
  // Foto/vídeo do Drive que vai junto (opcional)
  const file = driveFileId
    ? await db.query.driveFiles.findFirst({ where: and(eq(driveFiles.id, String(driveFileId)), eq(driveFiles.accountId, auth.accountId)) })
    : null;
  if (driveFileId && !file) return NextResponse.json({ error: "Arquivo do Drive não encontrado" }, { status: 404 });
  if (!shortcut || (!String(message || "").trim() && !file)) {
    return NextResponse.json({ error: "Informe o atalho e a mensagem (ou anexe uma foto/vídeo)" }, { status: 400 });
  }
  const [created] = await db
    .insert(quickReplies)
    .values({
      accountId: auth.accountId,
      shortcut: String(shortcut).replace(/^\/+/, "").trim().slice(0, 60),
      message: String(message || ""),
      mediaFileId: file?.id || null,
      mediaName: file ? file.name.slice(0, 200) : null,
      mediaKind: file ? file.kind : null,
    })
    .returning();
  return NextResponse.json(created, { status: 201 });
}
