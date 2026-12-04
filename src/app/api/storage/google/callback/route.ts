import { timingSafeEqual } from "node:crypto";
import { headers, cookies } from "next/headers";
import { NextResponse } from "next/server";

import { db } from "@/db";
import { googleDriveConnections } from "@/db/schema";
import { auth } from "@/lib/auth";
import {
  clearGoogleDriveAccessTokenCache,
  createGoogleDriveFolder,
  encryptDriveSecret,
  getGoogleDriveConfig,
  getGoogleDriveConnection,
} from "@/lib/google-drive";

const STATE_COOKIE = "librecord_google_drive_state";

function statesMatch(expected: string, actual: string) {
  const expectedBuffer = Buffer.from(expected);
  const actualBuffer = Buffer.from(actual);
  return (
    expectedBuffer.length === actualBuffer.length &&
    timingSafeEqual(expectedBuffer, actualBuffer)
  );
}

function profileRedirect(request: Request, result: "connected" | "error") {
  const url = new URL("/profile", request.url);
  url.searchParams.set("drive", result);
  const response = NextResponse.redirect(url);
  response.cookies.set(STATE_COOKIE, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/api/storage/google/callback",
    maxAge: 0,
  });
  return response;
}

export async function GET(request: Request) {
  if (!db) return profileRedirect(request, "error");

  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) return profileRedirect(request, "error");

  let config;
  try {
    config = getGoogleDriveConfig();
  } catch {
    return profileRedirect(request, "error");
  }
  if (session.user.email.toLowerCase() !== config.ownerEmail) {
    return profileRedirect(request, "error");
  }

  const requestUrl = new URL(request.url);
  const code = requestUrl.searchParams.get("code");
  const returnedState = requestUrl.searchParams.get("state");
  const stateCookie = (await cookies()).get(STATE_COOKIE)?.value;
  const googleError = requestUrl.searchParams.get("error");

  if (
    googleError ||
    !code ||
    !returnedState ||
    !stateCookie ||
    !statesMatch(stateCookie, returnedState)
  ) {
    return profileRedirect(request, "error");
  }

  try {
    const currentConnection = await getGoogleDriveConnection();
    const reusableConnection =
      currentConnection?.ownerEmail.toLowerCase() === config.ownerEmail
        ? currentConnection
        : null;
    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: config.clientId,
        client_secret: config.clientSecret,
        redirect_uri: config.redirectUri,
        grant_type: "authorization_code",
      }),
      cache: "no-store",
    });
    const tokenData: {
      access_token?: string;
      refresh_token?: string;
    } = await tokenResponse.json().catch(() => ({}));
    if (!tokenResponse.ok || !tokenData.access_token) {
      throw new Error("Google no devolvió los tokens necesarios.");
    }
    if (
      !tokenData.refresh_token &&
      !reusableConnection?.refreshTokenEncrypted
    ) {
      throw new Error("Google no devolvió un refresh token para esta cuenta.");
    }

    const userInfoResponse = await fetch(
      "https://openidconnect.googleapis.com/v1/userinfo",
      {
        headers: { Authorization: `Bearer ${tokenData.access_token}` },
        cache: "no-store",
      },
    );
    const userInfo: { email?: string; email_verified?: boolean } =
      await userInfoResponse.json().catch(() => ({}));
    if (
      !userInfoResponse.ok ||
      !userInfo.email_verified ||
      userInfo.email?.toLowerCase() !== config.ownerEmail
    ) {
      throw new Error("La cuenta de Google autorizada no es la propietaria.");
    }

    const folderId =
      reusableConnection?.folderId ||
      (await createGoogleDriveFolder(tokenData.access_token));
    const refreshTokenEncrypted = tokenData.refresh_token
      ? encryptDriveSecret(tokenData.refresh_token)
      : reusableConnection?.refreshTokenEncrypted;
    if (!refreshTokenEncrypted) {
      throw new Error("No hay un refresh token disponible para guardar.");
    }

    await db
      .insert(googleDriveConnections)
      .values({
        id: "primary",
        ownerEmail: config.ownerEmail,
        refreshTokenEncrypted,
        folderId,
      })
      .onConflictDoUpdate({
        target: googleDriveConnections.id,
        set: {
          ownerEmail: config.ownerEmail,
          refreshTokenEncrypted,
          folderId,
          updatedAt: new Date(),
        },
      });

    clearGoogleDriveAccessTokenCache();
    return profileRedirect(request, "connected");
  } catch (callbackError) {
    console.error("Google Drive OAuth callback failed", callbackError);
    return profileRedirect(request, "error");
  }
}
