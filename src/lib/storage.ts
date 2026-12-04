import { createHash, createHmac } from "node:crypto";

import { getGoogleDriveConfig, GoogleDriveStorageAdapter } from "@/lib/google-drive";

export interface StorageAdapter {
  provider: string;
  createUpload(input: {
    key: string;
    name: string;
    mimeType: string;
    sizeBytes: number;
  }): Promise<{
    uploadUrl: string | null;
    storageKey: string;
  }>;
  createDownload(input: {
    storageKey: string;
  }): Promise<{
    downloadUrl: string | null;
  }>;
  uploadChunk(input: {
    sessionUrl: string;
    contentRange: string;
    chunk: ArrayBuffer;
  }): Promise<{
    complete: boolean;
    uploadedBytes: number;
    storageKey: string | null;
  }>;
  getUploadStatus(input: {
    sessionUrl: string;
    totalBytes: number;
  }): Promise<{
    complete: boolean;
    uploadedBytes: number;
    storageKey: string | null;
  }>;
  downloadObject(input: { storageKey: string }): Promise<Response | null>;
  deleteObject(input: { storageKey: string }): Promise<void>;
}

export class PendingStorageAdapter implements StorageAdapter {
  provider = "pending";

  async createUpload(_input: { key: string }) {
    return {
      uploadUrl: null,
      storageKey: _input.key,
    };
  }

  async createDownload() {
    return {
      downloadUrl: null,
    };
  }

  async uploadChunk(): Promise<never> {
    throw new Error("No hay un proveedor de almacenamiento configurado.");
  }

  async getUploadStatus(): Promise<never> {
    throw new Error("No hay un proveedor de almacenamiento configurado.");
  }

  async downloadObject() {
    return null;
  }

  async deleteObject() {
  }
}

export function getStorageAdapter(provider?: string): StorageAdapter {
  const configuredProvider = provider || process.env.STORAGE_PROVIDER;

  if (configuredProvider === "google-drive") {
    getGoogleDriveConfig();
    return new GoogleDriveStorageAdapter();
  }
  if (configuredProvider === "pending") return new PendingStorageAdapter();

  const accountId = process.env.R2_ACCOUNT_ID;
  const accessKeyId = process.env.R2_ACCESS_KEY_ID;
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
  const bucketName = process.env.R2_BUCKET_NAME;

  if (
    (!configuredProvider || configuredProvider === "r2") &&
    accountId &&
    accessKeyId &&
    secretAccessKey &&
    bucketName
  ) {
    return new R2StorageAdapter({
      accountId,
      accessKeyId,
      secretAccessKey,
      bucketName,
    });
  }

  if (configuredProvider && configuredProvider !== "r2") {
    throw new Error(`Proveedor de almacenamiento no compatible: ${configuredProvider}.`);
  }

  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "Configura STORAGE_PROVIDER y las credenciales del proveedor de almacenamiento.",
    );
  }

  return new PendingStorageAdapter();
}

type R2Config = {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucketName: string;
};

function sha256(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

function hmac(key: string | Buffer, value: string) {
  return createHmac("sha256", key).update(value).digest();
}

function encodeR2Path(value: string) {
  return value
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
}

export class R2StorageAdapter implements StorageAdapter {
  provider = "r2";

  constructor(private readonly config: R2Config) {}

  private presign(method: "GET" | "PUT" | "DELETE", storageKey: string, expiresSeconds = 900) {
    const now = new Date();
    const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
    const dateStamp = amzDate.slice(0, 8);
    const region = "auto";
    const service = "s3";
    const host = `${this.config.accountId}.r2.cloudflarestorage.com`;
    const encodedPath = `/${encodeR2Path(this.config.bucketName)}/${encodeR2Path(storageKey)}`;
    const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;

    const query = new URLSearchParams({
      "X-Amz-Algorithm": "AWS4-HMAC-SHA256",
      "X-Amz-Credential": `${this.config.accessKeyId}/${credentialScope}`,
      "X-Amz-Date": amzDate,
      "X-Amz-Expires": String(expiresSeconds),
      "X-Amz-SignedHeaders": "host",
    });
    query.sort();

    const canonicalRequest = [
      method,
      encodedPath,
      query.toString(),
      `host:${host}\n`,
      "host",
      "UNSIGNED-PAYLOAD",
    ].join("\n");

    const stringToSign = [
      "AWS4-HMAC-SHA256",
      amzDate,
      credentialScope,
      sha256(canonicalRequest),
    ].join("\n");

    const kDate = hmac(`AWS4${this.config.secretAccessKey}`, dateStamp);
    const kRegion = hmac(kDate, region);
    const kService = hmac(kRegion, service);
    const kSigning = hmac(kService, "aws4_request");
    const signature = createHmac("sha256", kSigning)
      .update(stringToSign)
      .digest("hex");

    query.set("X-Amz-Signature", signature);
    return `https://${host}${encodedPath}?${query.toString()}`;
  }

  async createUpload(input: {
    key: string;
    name: string;
    mimeType: string;
    sizeBytes: number;
  }) {
    return {
      uploadUrl: this.presign("PUT", input.key),
      storageKey: input.key,
    };
  }

  async createDownload(input: { storageKey: string }) {
    return {
      downloadUrl: this.presign("GET", input.storageKey),
    };
  }

  async uploadChunk(): Promise<never> {
    throw new Error("La carga por fragmentos solo está disponible con Google Drive.");
  }

  async getUploadStatus(): Promise<never> {
    throw new Error("La carga por fragmentos solo está disponible con Google Drive.");
  }

  async downloadObject() {
    return null;
  }

  async deleteObject(input: { storageKey: string }) {
    const response = await fetch(this.presign("DELETE", input.storageKey), {
      method: "DELETE",
    });
    if (!response.ok) {
      throw new Error("No se pudo eliminar el objeto de almacenamiento.");
    }
  }
}
