import { and, desc, eq } from "drizzle-orm";
import { headers } from "next/headers";

import { auth } from "@/lib/auth";
import { db } from "@/db";
import { storedFiles } from "@/db/schema";
import {
  decryptDriveSecret,
  encryptDriveSecret,
  isGoogleDriveUploadSession,
} from "@/lib/google-drive";
import { getStorageAdapter, type StorageAdapter } from "@/lib/storage";

export async function GET() {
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

  const files = await db
    .select({
      id: storedFiles.id,
      ownerId: storedFiles.ownerId,
      name: storedFiles.name,
      mimeType: storedFiles.mimeType,
      sizeBytes: storedFiles.sizeBytes,
      storageProvider: storedFiles.storageProvider,
      visibility: storedFiles.visibility,
      expiresAt: storedFiles.expiresAt,
      createdAt: storedFiles.createdAt,
      updatedAt: storedFiles.updatedAt,
      uploadOffset: storedFiles.uploadOffset,
      storageKey: storedFiles.storageKey,
      uploadSessionEncrypted: storedFiles.uploadSessionEncrypted,
    })
    .from(storedFiles)
    .where(eq(storedFiles.ownerId, session.user.id))
    .orderBy(desc(storedFiles.createdAt));

  return Response.json({
    files: files.map(({ storageKey, uploadSessionEncrypted, ...file }) => ({
      ...file,
      uploadComplete:
        file.storageProvider === "r2" ||
        (file.storageProvider === "google-drive" &&
          typeof storageKey === "string" &&
          !uploadSessionEncrypted &&
          Number(file.uploadOffset) === Number(file.sizeBytes)),
    })),
  });
}

export async function POST(request: Request) {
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

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "JSON inválido." }, { status: 400 });
  }

  if (
    typeof body.name !== "string" ||
    typeof body.mimeType !== "string" ||
    typeof body.sizeBytes !== "number" ||
    !Number.isSafeInteger(body.sizeBytes)
  ) {
    return Response.json(
      { error: "Nombre, tipo y tamaño son obligatorios." },
      { status: 400 },
    );
  }

  const name = body.name.replace(/[\u0000-\u001f\u007f]/g, "_").trim();
  if (!name || name.length > 255 || body.mimeType.length > 255) {
    return Response.json(
      { error: "Los metadatos exceden el tamaño permitido." },
      { status: 400 },
    );
  }
  const mimeType =
    /^[a-z0-9][a-z0-9!#$&^_.+-]{0,126}\/[a-z0-9][a-z0-9!#$&^_.+-]{0,126}$/i.test(
      body.mimeType,
    )
      ? body.mimeType
      : "application/octet-stream";

  if (body.sizeBytes < 0 || body.sizeBytes > 5 * 1024 * 1024 * 1024) {
    return Response.json(
      { error: "El archivo excede el límite inicial de 5 GB." },
      { status: 400 },
    );
  }

  const safeName =
    name
      .replace(/[^a-zA-Z0-9._-]/g, "_")
      .replace(/^\.+/, "")
      .slice(0, 120) || "archivo";
  const key = `private/${session.user.id}/${crypto.randomUUID()}/${safeName}`;
  let adapter: StorageAdapter | null = null;
  let upload: Awaited<ReturnType<StorageAdapter["createUpload"]>> | null = null;
  let uploadSessionEncrypted: string | null = null;
  try {
    adapter = getStorageAdapter();
    upload = await adapter.createUpload({
      key,
      name,
      mimeType,
      sizeBytes: body.sizeBytes,
    });
    if (adapter.provider === "google-drive") {
      if (
        body.sizeBytes > 0 &&
        !isGoogleDriveUploadSession(upload.storageKey)
      ) {
        throw new Error("Google Drive no devolvió una sesión de carga válida.");
      }
      if (body.sizeBytes > 0) {
        uploadSessionEncrypted = encryptDriveSecret(upload.storageKey);
      }
    }
  } catch (storageError) {
    if (adapter && upload?.storageKey) {
      try {
        await adapter.deleteObject({ storageKey: upload.storageKey });
      } catch (cleanupError) {
        console.error("Could not cancel incomplete storage session", cleanupError);
      }
    }
    return Response.json(
      {
        error:
          storageError instanceof Error
            ? storageError.message
            : "No se pudo iniciar el almacenamiento.",
      },
      { status: 503 },
    );
  }
  if (!adapter || !upload) {
    throw new Error("No se pudo preparar la carga del archivo.");
  }

  let file: typeof storedFiles.$inferSelect | undefined;
  try {
    [file] = await db
      .insert(storedFiles)
      .values({
        ownerId: session.user.id,
        name,
        mimeType,
        sizeBytes: String(body.sizeBytes),
        storageProvider: adapter.provider,
        storageKey:
          adapter.provider === "google-drive" && body.sizeBytes > 0
            ? null
            : upload.storageKey,
        uploadSessionEncrypted,
        visibility:
          body.visibility === "public" ? "public" : "private",
      })
      .returning();
  } catch (insertError) {
    if (upload.storageKey) {
      try {
        await adapter.deleteObject({ storageKey: upload.storageKey });
      } catch (cleanupError) {
        console.error("Could not cancel orphaned storage upload", cleanupError);
      }
    }
    throw insertError;
  }
  if (!file) {
    throw new Error("No se pudo guardar el registro del archivo.");
  }

  const publicFile = {
    id: file.id,
    ownerId: file.ownerId,
    name: file.name,
    mimeType: file.mimeType,
    sizeBytes: file.sizeBytes,
    storageProvider: file.storageProvider,
    visibility: file.visibility,
    expiresAt: file.expiresAt,
    createdAt: file.createdAt,
    updatedAt: file.updatedAt,
  };

  return Response.json({
    file: publicFile,
    uploadUrl: upload.uploadUrl,
    uploadMode:
      adapter.provider === "google-drive"
        ? body.sizeBytes === 0
          ? "complete"
          : "chunked"
        : "direct",
  }, { status: 201 });
}

export async function DELETE(request: Request) {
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

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "JSON inválido." }, { status: 400 });
  }

  if (typeof body.id !== "string") {
    return Response.json({ error: "ID de archivo inválido." }, { status: 400 });
  }

  const [target] = await db
    .select()
    .from(storedFiles)
    .where(
      and(
        eq(storedFiles.id, body.id),
        eq(storedFiles.ownerId, session.user.id),
      ),
    )
    .limit(1);

  if (!target) {
    return Response.json({ error: "Archivo no encontrado." }, { status: 404 });
  }

  if (target.storageKey || target.uploadSessionEncrypted) {
    try {
      const storageKey =
        target.storageProvider === "google-drive" &&
        target.uploadSessionEncrypted
          ? decryptDriveSecret(target.uploadSessionEncrypted)
          : target.storageKey;
      if (storageKey) {
        await getStorageAdapter(target.storageProvider).deleteObject({
          storageKey,
        });
      }
    } catch (deleteError) {
      console.error("Storage deletion failed", deleteError);
      return Response.json(
        {
          error: "No se pudo eliminar el archivo del almacén.",
        },
        { status: 502 },
      );
    }
  }

  await db
    .delete(storedFiles)
    .where(
      and(
        eq(storedFiles.id, target.id),
        eq(storedFiles.ownerId, session.user.id),
      ),
    );

  return Response.json({ deleted: true });
}
