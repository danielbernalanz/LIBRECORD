import { and, eq } from "drizzle-orm";
import { headers } from "next/headers";

import { db } from "@/db";
import { storedFiles } from "@/db/schema";
import { auth } from "@/lib/auth";
import { getStorageAdapter } from "@/lib/storage";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  if (!db) {
    return Response.json(
      { error: "DATABASE_URL no está configurada." },
      { status: 503 },
    );
  }

  const session = await auth.api.getSession({
    headers: await headers(),
  });
  if (!session?.user) {
    return Response.json({ error: "Inicia sesión." }, { status: 401 });
  }

  const { id } = await context.params;
  const [file] = await db
    .select()
    .from(storedFiles)
    .where(
      and(
        eq(storedFiles.id, id),
        eq(storedFiles.ownerId, session.user.id),
      ),
    )
    .limit(1);

  if (!file) {
    return Response.json({ error: "Archivo no encontrado." }, { status: 404 });
  }
  if (!file.storageKey) {
    return Response.json(
      { error: "El archivo aún no tiene almacenamiento configurado." },
      { status: 409 },
    );
  }

  const adapter = getStorageAdapter(file.storageProvider);
  if (file.storageProvider === "google-drive") {
    return Response.json({
      downloadUrl: `/api/files/${encodeURIComponent(file.id)}/content`,
    });
  }

  const download = await adapter.createDownload({
    storageKey: file.storageKey,
  });

  if (!download.downloadUrl) {
    return Response.json(
      { error: "La descarga no está disponible en este entorno." },
      { status: 503 },
    );
  }

  return Response.json({ downloadUrl: download.downloadUrl });
}
