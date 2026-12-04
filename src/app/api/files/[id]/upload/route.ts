import { and, eq } from "drizzle-orm";
import { headers } from "next/headers";

import { db } from "@/db";
import { storedFiles } from "@/db/schema";
import { auth } from "@/lib/auth";
import {
  decryptDriveSecret,
  isGoogleDriveUploadSession,
} from "@/lib/google-drive";
import { getStorageAdapter } from "@/lib/storage";

const MAX_CHUNK_BYTES = 4 * 1024 * 1024;
const DRIVE_CHUNK_GRANULARITY = 256 * 1024;

async function readChunk(request: Request) {
  if (!request.body) return new ArrayBuffer(0);
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_CHUNK_BYTES) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const result = new Uint8Array(total);
  let offset = 0;
  for (const part of chunks) {
    result.set(part, offset);
    offset += part.byteLength;
  }
  return result.buffer;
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
  if (file.storageProvider !== "google-drive") {
    return Response.json(
      { error: "La carga reanudable no está disponible para este proveedor." },
      { status: 409 },
    );
  }
  if (!file.uploadSessionEncrypted) {
    return Response.json({
      complete: Boolean(file.storageKey),
      uploadedBytes: Number(file.uploadOffset),
      totalBytes: Number(file.sizeBytes),
    });
  }

  try {
    const sessionUrl = decryptDriveSecret(file.uploadSessionEncrypted);
    if (!isGoogleDriveUploadSession(sessionUrl)) {
      return Response.json(
        { error: "La sesión de carga de Google Drive no es válida." },
        { status: 409 },
      );
    }
    const totalBytes = Number(file.sizeBytes);
    const result = await getStorageAdapter(file.storageProvider).getUploadStatus({
      sessionUrl,
      totalBytes,
    });
    if (
      result.uploadedBytes < 0 ||
      result.uploadedBytes > totalBytes ||
      (result.complete && !result.storageKey)
    ) {
      throw new Error("Google Drive devolvió un estado de carga inválido.");
    }

    await db
      .update(storedFiles)
      .set({
        storageKey: result.storageKey ?? file.storageKey,
        uploadSessionEncrypted: result.complete
          ? null
          : file.uploadSessionEncrypted,
        uploadOffset: String(result.uploadedBytes),
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(storedFiles.id, file.id),
          eq(storedFiles.ownerId, session.user.id),
        ),
      );
    return Response.json({
      complete: result.complete,
      uploadedBytes: result.uploadedBytes,
      totalBytes,
    });
  } catch (statusError) {
    console.error("Google Drive upload status check failed", statusError);
    return Response.json(
      {
        error:
          statusError instanceof Error
            ? statusError.message
            : "No se pudo consultar la carga de Google Drive.",
      },
      { status: 502 },
    );
  }
}

export async function POST(
  request: Request,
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
  if (
    file.storageProvider !== "google-drive" ||
    !file.uploadSessionEncrypted
  ) {
    return Response.json(
      { error: "El archivo no tiene una carga de Google Drive pendiente." },
      { status: 409 },
    );
  }
  let sessionUrl: string;
  try {
    sessionUrl = decryptDriveSecret(file.uploadSessionEncrypted);
  } catch {
    return Response.json(
      { error: "No se pudo leer de forma segura la sesión de carga." },
      { status: 409 },
    );
  }
  if (!isGoogleDriveUploadSession(sessionUrl)) {
    return Response.json(
      { error: "La sesión de carga de Google Drive no es válida." },
      { status: 409 },
    );
  }

  const totalBytes = Number(file.sizeBytes);
  const offset = Number(file.uploadOffset);
  const contentRange = request.headers.get("content-range");
  if (!Number.isSafeInteger(totalBytes) || !Number.isSafeInteger(offset)) {
    return Response.json({ error: "Metadatos de carga inválidos." }, { status: 409 });
  }

  const chunk = await readChunk(request);
  if (!chunk) {
    return Response.json(
      { error: "Cada fragmento debe ser de 4 MB o menos." },
      { status: 413 },
    );
  }

  let validRange = false;
  if (totalBytes === 0) {
    validRange = contentRange === "bytes */0" && chunk.byteLength === 0;
  } else if (contentRange) {
    const match = contentRange.match(/^bytes (\d+)-(\d+)\/(\d+)$/);
    if (match) {
      const start = Number(match[1]);
      const end = Number(match[2]);
      const declaredTotal = Number(match[3]);
      validRange =
        declaredTotal === totalBytes &&
        start === offset &&
        end >= start &&
        end < totalBytes &&
        end - start + 1 === chunk.byteLength &&
        chunk.byteLength > 0 &&
        (end + 1 === totalBytes ||
          chunk.byteLength % DRIVE_CHUNK_GRANULARITY === 0);
    }
  }
  if (!validRange) {
    return Response.json(
      { error: "El rango del fragmento no coincide con la carga esperada." },
      { status: 416 },
    );
  }

  try {
    const adapter = getStorageAdapter(file.storageProvider);
    const result = await adapter.uploadChunk({
      sessionUrl,
      contentRange: contentRange!,
      chunk,
    });

    if (
      result.uploadedBytes < offset ||
      result.uploadedBytes > totalBytes ||
      (result.complete && !result.storageKey)
    ) {
      throw new Error("Google Drive devolvió un estado de carga inválido.");
    }

    await db
      .update(storedFiles)
      .set({
        storageKey: result.storageKey ?? file.storageKey,
        uploadSessionEncrypted: result.complete
          ? null
          : file.uploadSessionEncrypted,
        uploadOffset: String(result.uploadedBytes),
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(storedFiles.id, file.id),
          eq(storedFiles.ownerId, session.user.id),
        ),
      );

    return Response.json({
      complete: result.complete,
      uploadedBytes: result.uploadedBytes,
      totalBytes,
    });
  } catch (uploadError) {
    console.error("Google Drive chunk upload failed", uploadError);
    return Response.json(
      {
        error:
          uploadError instanceof Error
            ? uploadError.message
            : "No se pudo subir el fragmento a Google Drive.",
      },
      { status: 502 },
    );
  }
}
