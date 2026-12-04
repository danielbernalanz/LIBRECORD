import { desc, eq } from "drizzle-orm";
import { headers } from "next/headers";

import { auth } from "@/lib/auth";
import { db } from "@/db";
import { storedFiles } from "@/db/schema";
import { getStorageAdapter } from "@/lib/storage";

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
    .select()
    .from(storedFiles)
    .where(eq(storedFiles.ownerId, session.user.id))
    .orderBy(desc(storedFiles.createdAt));

  return Response.json({ files });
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
    typeof body.sizeBytes !== "number"
  ) {
    return Response.json(
      { error: "Nombre, tipo y tamaño son obligatorios." },
      { status: 400 },
    );
  }

  if (body.name.length > 255 || body.mimeType.length > 255) {
    return Response.json(
      { error: "Los metadatos exceden el tamaño permitido." },
      { status: 400 },
    );
  }

  if (body.sizeBytes < 0 || body.sizeBytes > 5 * 1024 * 1024 * 1024) {
    return Response.json(
      { error: "El archivo excede el límite inicial de 5 GB." },
      { status: 400 },
    );
  }

  const key = `private/${session.user.id}/${crypto.randomUUID()}/${body.name}`;
  const adapter = getStorageAdapter();
  const upload = await adapter.createUpload({
    key,
    name: body.name,
    mimeType: body.mimeType,
    sizeBytes: body.sizeBytes,
  });

  const [file] = await db
    .insert(storedFiles)
    .values({
      ownerId: session.user.id,
      name: body.name,
      mimeType: body.mimeType,
      sizeBytes: String(body.sizeBytes),
      storageProvider: adapter.provider,
      storageKey: upload.storageKey,
      visibility:
        body.visibility === "public" ? "public" : "private",
    })
    .returning();

  return Response.json({
    file,
    uploadUrl: upload.uploadUrl,
  }, { status: 201 });
}
