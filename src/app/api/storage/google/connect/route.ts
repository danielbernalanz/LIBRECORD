import { randomBytes } from "node:crypto";
import { headers } from "next/headers";
import { NextResponse } from "next/server";

import { db } from "@/db";
import { auth } from "@/lib/auth";
import { getGoogleDriveConfig } from "@/lib/google-drive";

const STATE_COOKIE = "librecord_google_drive_state";

export async function GET() {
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
  if (process.env.STORAGE_PROVIDER !== "google-drive") {
    return Response.json(
      { error: "Configura STORAGE_PROVIDER=google-drive en el servidor." },
      { status: 503 },
    );
  }

  let config;
  try {
    config = getGoogleDriveConfig();
  } catch (configurationError) {
    return Response.json(
      {
        error:
          configurationError instanceof Error
            ? configurationError.message
            : "Google Drive no está configurado.",
      },
      { status: 503 },
    );
  }

  if (session.user.email.toLowerCase() !== config.ownerEmail) {
    return Response.json(
      { error: "Solo la cuenta propietaria puede conectar Google Drive." },
      { status: 403 },
    );
  }

  const state = randomBytes(32).toString("base64url");
  const authorizationUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  authorizationUrl.search = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    response_type: "code",
    scope:
      "openid email https://www.googleapis.com/auth/drive.file",
    access_type: "offline",
    prompt: "consent",
    state,
  }).toString();

  const response = NextResponse.redirect(authorizationUrl);
  response.cookies.set(STATE_COOKIE, state, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/api/storage/google/callback",
    maxAge: 600,
  });
  return response;
}
