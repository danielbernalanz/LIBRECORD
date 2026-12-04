import { eq } from "drizzle-orm";
import { headers } from "next/headers";

import { db } from "@/db";
import { googleDriveConnections } from "@/db/schema";
import { auth } from "@/lib/auth";
import {
  getGoogleDriveConfig,
  getGoogleDriveConnection,
  clearGoogleDriveAccessTokenCache,
  revokeGoogleDriveConnection,
} from "@/lib/google-drive";

async function getSession() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) {
    return {
      session: null,
      response: Response.json({ error: "Inicia sesión." }, { status: 401 }),
    };
  }
  return { session, response: null };
}

async function requireOwner() {
  const { session, response } = await getSession();
  if (response) return response;
  const ownerEmail = process.env.GOOGLE_DRIVE_OWNER_EMAIL?.trim().toLowerCase();
  if (!ownerEmail || session?.user.email.toLowerCase() !== ownerEmail) {
    return Response.json(
      { error: "Solo la cuenta propietaria puede administrar Google Drive." },
      { status: 403 },
    );
  }
  return null;
}

export async function GET() {
  if (!db) {
    return Response.json(
      { error: "DATABASE_URL no está configurada." },
      { status: 503 },
    );
  }

  const { session, response } = await getSession();
  if (response) return response;

  const ownerEmail = process.env.GOOGLE_DRIVE_OWNER_EMAIL?.trim().toLowerCase();
  const canManage = Boolean(
    ownerEmail && session?.user.email.toLowerCase() === ownerEmail,
  );
  if (!canManage) {
    return Response.json({
      canManage: false,
      configured: false,
      connected: false,
      provider: process.env.STORAGE_PROVIDER || "r2",
    });
  }
  let configured = false;
  if (process.env.STORAGE_PROVIDER === "google-drive") {
    try {
      getGoogleDriveConfig();
      configured = true;
    } catch {
      configured = false;
    }
  }
  const connection = await getGoogleDriveConnection();
  return Response.json({
    canManage,
    configured,
    connected: Boolean(configured && connection?.refreshTokenEncrypted),
    accountEmail: configured && connection?.refreshTokenEncrypted
      ? connection.ownerEmail
      : null,
    provider: process.env.STORAGE_PROVIDER || "r2",
  });
}

export async function DELETE() {
  if (!db) {
    return Response.json(
      { error: "DATABASE_URL no está configurada." },
      { status: 503 },
    );
  }

  const ownerError = await requireOwner();
  if (ownerError) return ownerError;

  const connection = await getGoogleDriveConnection();
  if (!connection?.refreshTokenEncrypted) {
    return Response.json({ error: "Google Drive no está conectado." }, { status: 404 });
  }

  try {
    await revokeGoogleDriveConnection(connection);
  } catch (revokeError) {
    console.error("Google Drive token revocation failed", revokeError);
    return Response.json(
      { error: "No se pudo revocar el acceso de Google Drive." },
      { status: 502 },
    );
  }

  await db
    .update(googleDriveConnections)
    .set({
      refreshTokenEncrypted: null,
      updatedAt: new Date(),
    })
    .where(eq(googleDriveConnections.id, "primary"));
  clearGoogleDriveAccessTokenCache();

  return Response.json({ disconnected: true });
}
