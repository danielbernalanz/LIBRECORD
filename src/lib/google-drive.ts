import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";
import { eq } from "drizzle-orm";

import { db } from "@/db";
import { googleDriveConnections } from "@/db/schema";

const DRIVE_API = "https://www.googleapis.com/drive/v3";
const DRIVE_UPLOAD_API = "https://www.googleapis.com/upload/drive/v3/files";
const OAUTH_TOKEN_URL = "https://oauth2.googleapis.com/token";
const OAUTH_REVOKE_URL = "https://oauth2.googleapis.com/revoke";
const FOLDER_MIME_TYPE = "application/vnd.google-apps.folder";
let cachedAccessToken: string | null = null;
let cachedAccessTokenExpiresAt = 0;
let accessTokenRequest: Promise<string> | null = null;

export type GoogleDriveConfig = {
  clientId: string;
  clientSecret: string;
  ownerEmail: string;
  redirectUri: string;
};

export function getGoogleDriveConfig(): GoogleDriveConfig {
  const { GOOGLE_DRIVE_CLIENT_ID, GOOGLE_DRIVE_CLIENT_SECRET } = process.env;
  const ownerEmail = process.env.GOOGLE_DRIVE_OWNER_EMAIL?.trim().toLowerCase();

  if (!GOOGLE_DRIVE_CLIENT_ID || !GOOGLE_DRIVE_CLIENT_SECRET || !ownerEmail) {
    throw new Error(
      "Configura GOOGLE_DRIVE_CLIENT_ID, GOOGLE_DRIVE_CLIENT_SECRET y GOOGLE_DRIVE_OWNER_EMAIL.",
    );
  }
  encryptionKey();

  const baseUrl = process.env.BETTER_AUTH_URL || "http://localhost:3000";
  const redirectUri =
    process.env.GOOGLE_DRIVE_REDIRECT_URI ||
    new URL("/api/storage/google/callback", baseUrl).toString();

  return {
    clientId: GOOGLE_DRIVE_CLIENT_ID,
    clientSecret: GOOGLE_DRIVE_CLIENT_SECRET,
    ownerEmail,
    redirectUri,
  };
}

function encryptionKey() {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error(
      "Configura BETTER_AUTH_SECRET con al menos 32 caracteres para proteger el token de Google Drive.",
    );
  }
  return createHash("sha256").update(secret).digest();
}

export function encryptDriveSecret(value: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const encrypted = Buffer.concat([
    cipher.update(value, "utf8"),
    cipher.final(),
  ]);
  return [
    iv.toString("base64url"),
    cipher.getAuthTag().toString("base64url"),
    encrypted.toString("base64url"),
  ].join(".");
}

export function decryptDriveSecret(value: string) {
  const [iv, authTag, encrypted] = value.split(".");
  if (!iv || !authTag || !encrypted) {
    throw new Error("El token guardado de Google Drive no es válido.");
  }
  const decipher = createDecipheriv(
    "aes-256-gcm",
    encryptionKey(),
    Buffer.from(iv, "base64url"),
  );
  decipher.setAuthTag(Buffer.from(authTag, "base64url"));
  return Buffer.concat([
    decipher.update(Buffer.from(encrypted, "base64url")),
    decipher.final(),
  ]).toString("utf8");
}

export async function getGoogleDriveConnection() {
  if (!db) return null;
  const [connection] = await db
    .select()
    .from(googleDriveConnections)
    .where(eq(googleDriveConnections.id, "primary"))
    .limit(1);
  return connection ?? null;
}

export async function revokeGoogleDriveConnection(
  connection: NonNullable<Awaited<ReturnType<typeof getGoogleDriveConnection>>>,
) {
  if (!connection.refreshTokenEncrypted) {
    throw new Error("Google Drive no tiene un token activo para revocar.");
  }
  const refreshToken = decryptDriveSecret(connection.refreshTokenEncrypted);
  const response = await fetch(OAUTH_REVOKE_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ token: refreshToken }),
    cache: "no-store",
  });
  if (!response.ok) {
    throw new Error("Google no pudo revocar el acceso de LIBRECORD.");
  }
  cachedAccessToken = null;
  cachedAccessTokenExpiresAt = 0;
}

export function clearGoogleDriveAccessTokenCache() {
  cachedAccessToken = null;
  cachedAccessTokenExpiresAt = 0;
}

export async function refreshGoogleDriveAccessToken() {
  const config = getGoogleDriveConfig();
  if (
    cachedAccessToken &&
    cachedAccessTokenExpiresAt > Date.now() + 60_000
  ) {
    return cachedAccessToken;
  }
  if (accessTokenRequest) return accessTokenRequest;

  accessTokenRequest = requestGoogleDriveAccessToken(config);
  try {
    return await accessTokenRequest;
  } finally {
    accessTokenRequest = null;
  }
}

async function requestGoogleDriveAccessToken(config: GoogleDriveConfig) {
  const connection = await getGoogleDriveConnection();
  if (!connection?.refreshTokenEncrypted) {
    throw new Error("Primero conecta la cuenta propietaria de Google Drive.");
  }
  if (connection.ownerEmail.toLowerCase() !== config.ownerEmail) {
    throw new Error(
      "La cuenta conectada no coincide con GOOGLE_DRIVE_OWNER_EMAIL.",
    );
  }

  const refreshToken = decryptDriveSecret(connection.refreshTokenEncrypted);
  const response = await fetch(OAUTH_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: config.clientId,
      client_secret: config.clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
    cache: "no-store",
  });

  const tokenData: { access_token?: string; expires_in?: number } = await response
    .json()
    .catch(() => ({}));
  if (!response.ok || !tokenData.access_token) {
    throw new Error(
      "No se pudo renovar el acceso a Google Drive. Vuelve a conectar la cuenta propietaria.",
    );
  }
  cachedAccessToken = tokenData.access_token;
  cachedAccessTokenExpiresAt =
    Date.now() + Math.max(60, tokenData.expires_in || 3600) * 1000;
  return tokenData.access_token;
}

export async function createGoogleDriveFolder(accessToken: string) {
  const response = await fetch(`${DRIVE_API}/files?fields=id`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      name: "LIBRECORD",
      mimeType: FOLDER_MIME_TYPE,
    }),
    cache: "no-store",
  });
  const data: { id?: string } = await response.json().catch(() => ({}));
  if (!response.ok || !data.id) {
    throw new Error("No se pudo crear la carpeta de LIBRECORD en Google Drive.");
  }
  return data.id;
}

export function isGoogleDriveUploadSession(value: string) {
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      url.hostname === "www.googleapis.com" &&
      url.pathname === "/upload/drive/v3/files"
    );
  } catch {
    return false;
  }
}

export class GoogleDriveStorageAdapter {
  readonly provider = "google-drive";

  async createUpload(input: {
    key: string;
    name: string;
    mimeType: string;
    sizeBytes: number;
  }) {
    const connection = await getGoogleDriveConnection();
    if (!connection) {
      throw new Error("Conecta primero la cuenta propietaria de Google Drive.");
    }

    const accessToken = await refreshGoogleDriveAccessToken();
    if (input.sizeBytes === 0) {
      const response = await fetch(`${DRIVE_API}/files?fields=id`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json; charset=UTF-8",
        },
        body: JSON.stringify({
          name: input.name,
          mimeType: input.mimeType,
          parents: [connection.folderId],
        }),
        cache: "no-store",
      });
      const result: { id?: string } = await response.json().catch(() => ({}));
      if (!response.ok || typeof result.id !== "string") {
        throw new Error(
          `Google Drive no pudo crear el archivo vacío (HTTP ${response.status}).`,
        );
      }
      return { uploadUrl: null, storageKey: result.id };
    }

    const response = await fetch(
      `${DRIVE_UPLOAD_API}?uploadType=resumable&fields=id,name,mimeType,size`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json; charset=UTF-8",
          "X-Upload-Content-Type": input.mimeType,
          "X-Upload-Content-Length": String(input.sizeBytes),
        },
        body: JSON.stringify({
          name: input.name,
          mimeType: input.mimeType,
          parents: [connection.folderId],
        }),
        cache: "no-store",
      },
    );

    const uploadUrl = response.headers.get("location");
    if (!response.ok || !uploadUrl || !isGoogleDriveUploadSession(uploadUrl)) {
      throw new Error(
        `Google Drive no pudo iniciar la carga (HTTP ${response.status}).`,
      );
    }
    return { uploadUrl: null, storageKey: uploadUrl };
  }

  async uploadChunk(input: {
    sessionUrl: string;
    contentRange: string;
    chunk: ArrayBuffer;
  }) {
    if (!isGoogleDriveUploadSession(input.sessionUrl)) {
      throw new Error("La sesión de carga de Google Drive no es válida.");
    }
    const accessToken = await refreshGoogleDriveAccessToken();
    const response = await fetch(input.sessionUrl, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/octet-stream",
        "Content-Range": input.contentRange,
      },
      body: input.chunk,
      cache: "no-store",
    });

    if (response.status === 308) {
      const range = response.headers.get("range");
      const match = range?.match(/^bytes=0-(\d+)$/);
      return {
        complete: false,
        uploadedBytes: match ? Number(match[1]) + 1 : 0,
        storageKey: null,
      };
    }

    const result: { id?: string } = await response.json().catch(() => ({}));
    if (
      (response.status !== 200 && response.status !== 201) ||
      typeof result.id !== "string"
    ) {
      throw new Error(
        `Google Drive rechazó el fragmento de carga (HTTP ${response.status}).`,
      );
    }

    let uploadedBytes = 0;
    if (input.contentRange !== "bytes */0") {
      const finalRange = input.contentRange.match(/-(\d+)\/(\d+)$/);
      if (!finalRange || Number(finalRange[1]) + 1 !== Number(finalRange[2])) {
        throw new Error("Google Drive completó una carga con rango inválido.");
      }
      uploadedBytes = Number(finalRange[2]);
    }

    return {
      complete: true,
      uploadedBytes,
      storageKey: result.id,
    };
  }

  async getUploadStatus(input: {
    sessionUrl: string;
    totalBytes: number;
  }) {
    if (!isGoogleDriveUploadSession(input.sessionUrl)) {
      throw new Error("La sesión de carga de Google Drive no es válida.");
    }
    const accessToken = await refreshGoogleDriveAccessToken();
    const response = await fetch(input.sessionUrl, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Range": `bytes */${input.totalBytes}`,
      },
      body: new ArrayBuffer(0),
      cache: "no-store",
    });

    if (response.status === 308) {
      const range = response.headers.get("range");
      const match = range?.match(/^bytes=0-(\d+)$/);
      return {
        complete: false,
        uploadedBytes: match ? Number(match[1]) + 1 : 0,
        storageKey: null,
      };
    }

    const result: { id?: string } = await response.json().catch(() => ({}));
    if (
      (response.status !== 200 && response.status !== 201) ||
      typeof result.id !== "string"
    ) {
      throw new Error(
        `Google Drive no pudo consultar la carga (HTTP ${response.status}).`,
      );
    }
    return {
      complete: true,
      uploadedBytes: input.totalBytes,
      storageKey: result.id,
    };
  }

  async createDownload() {
    return { downloadUrl: null };
  }

  async downloadObject(input: { storageKey: string }) {
    const accessToken = await refreshGoogleDriveAccessToken();
    const response = await fetch(
      `${DRIVE_API}/files/${encodeURIComponent(input.storageKey)}?alt=media`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
        cache: "no-store",
      },
    );
    if (!response.ok || !response.body) {
      throw new Error(
        `Google Drive no pudo descargar el archivo (HTTP ${response.status}).`,
      );
    }
    return response;
  }

  async deleteObject(input: { storageKey: string }) {
    const accessToken = await refreshGoogleDriveAccessToken();
    if (isGoogleDriveUploadSession(input.storageKey)) {
      const response = await fetch(input.storageKey, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${accessToken}` },
        cache: "no-store",
      });
      if (!response.ok && response.status !== 404 && response.status !== 410) {
        throw new Error(
          `Google Drive no pudo cancelar la carga (HTTP ${response.status}).`,
        );
      }
      return;
    }

    const response = await fetch(
      `${DRIVE_API}/files/${encodeURIComponent(input.storageKey)}`,
      {
        method: "DELETE",
        headers: { Authorization: `Bearer ${accessToken}` },
        cache: "no-store",
      },
    );
    if (!response.ok && response.status !== 404) {
      throw new Error(
        `Google Drive no pudo eliminar el archivo (HTTP ${response.status}).`,
      );
    }
  }
}
