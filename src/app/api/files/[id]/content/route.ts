import { and, eq } from "drizzle-orm";
import { headers } from "next/headers";

import { db } from "@/db";
import { storedFiles } from "@/db/schema";
import { auth } from "@/lib/auth";
import { getStorageAdapter } from "@/lib/storage";

function encodeFilename(name: string) {
  const safeName = name.replace(/[\u0000-\u001f\u007f"\\]/g, "_");
  const fallback = safeName.replace(/[^\x20-\x7e]/g, "_");
  const encoded = encodeURIComponent(safeName).replace(
    /['()*]/g,
    (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `attachment; filename="${fallback}"; filename*=UTF-8''${encoded}`;
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  if (!db) {
    return Response.json(
      { error: "DATABASE_URL no está configurada." },
      { status: 503 },
    );
  }

  const session = await auth.api.getSession({ headers: await headers() });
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
  if (file.storageProvider !== "google-drive" || !file.storageKey) {
    return Response.json(
      { error: "El archivo no está disponible en Google Drive." },
      { status: 409 },
    );
  }

  try {
    const remote = await getStorageAdapter(file.storageProvider).downloadObject({
      storageKey: file.storageKey,
    });
    if (!remote?.body) {
      return Response.json(
        { error: "La descarga no está disponible." },
        { status: 503 },
      );
    }

    const mimeType =
      /^[a-z0-9][a-z0-9!#$&^_.+-]{0,126}\/[a-z0-9][a-z0-9!#$&^_.+-]{0,126}$/i.test(
        file.mimeType,
      )
        ? file.mimeType
        : "application/octet-stream";
    const responseHeaders = new Headers({
      "Content-Type": mimeType,
      "Content-Disposition": encodeFilename(file.name),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    });
    const contentLength = remote.headers.get("content-length");
    if (contentLength) responseHeaders.set("Content-Length", contentLength);
    return new Response(remote.body, {
      status: 200,
      headers: responseHeaders,
    });
  } catch (downloadError) {
    console.error("Google Drive download failed", downloadError);
    return Response.json(
      {
        error:
          downloadError instanceof Error
            ? downloadError.message
            : "No se pudo descargar el archivo.",
      },
      { status: 502 },
    );
  }
}
