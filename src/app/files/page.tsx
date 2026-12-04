"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { uploadFileToGoogleDrive } from "@/lib/upload-drive";

type StoredFile = {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: string;
  storageProvider: string;
  visibility: string;
  createdAt: string;
  uploadComplete: boolean;
};

export default function FilesPage() {
  const [files, setFiles] = useState<StoredFile[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);

  const loadFiles = async () => {
    const response = await fetch("/api/files", { cache: "no-store" });
    const data = await response.json();
    if (!response.ok) {
      setError(data.error || "No se pudieron cargar los archivos.");
      return;
    }
    setFiles(data.files);
  };

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/files", {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) {
          setError(data.error || "No se pudieron cargar los archivos.");
          return;
        }
        setFiles(data.files);
      })
      .catch((loadError: unknown) => {
        if (loadError instanceof DOMException && loadError.name === "AbortError") {
          return;
        }
        setError("No se pudieron cargar los archivos.");
      });

    return () => controller.abort();
  }, []);

  const registerFile = async (file: globalThis.File) => {
    setBusy(true);
    setError("");
    setUploadProgress(0);
    let fileId: string | null = null;
    try {
      const response = await fetch("/api/files", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: file.name,
          mimeType: file.type || "application/octet-stream",
          sizeBytes: file.size,
          visibility: "private",
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "No se pudo registrar.");
      fileId = data.file?.id ?? null;
      if (data.uploadUrl) {
        const upload = await fetch(data.uploadUrl, {
          method: "PUT",
          body: file,
          headers: { "Content-Type": file.type || "application/octet-stream" },
        });
        if (!upload.ok) throw new Error("No se pudo cargar el archivo.");
        setUploadProgress(100);
      } else if (data.uploadMode === "complete") {
        setUploadProgress(100);
      } else if (data.uploadMode === "chunked" && fileId) {
        await uploadFileToGoogleDrive(fileId, file, setUploadProgress);
      } else {
        throw new Error("No hay un proveedor de almacenamiento conectado.");
      }
      await loadFiles();
    } catch (fileError) {
      if (fileId) {
        try {
          const cleanup = await fetch("/api/files", {
            method: "DELETE",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id: fileId }),
          });
          if (!cleanup.ok) {
            console.error("Could not clean up incomplete file upload", fileId);
          }
        } catch (cleanupError) {
          console.error("Could not clean up incomplete file upload", cleanupError);
        }
      }
      setError(
        fileError instanceof Error
          ? fileError.message
          : "No se pudo registrar el archivo.",
      );
    } finally {
      setBusy(false);
    }
  };

  const downloadFile = async (file: StoredFile) => {
    setError("");
    try {
      const response = await fetch(`/api/files/${file.id}/download`, {
        method: "POST",
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "No se pudo descargar.");
      window.location.assign(data.downloadUrl);
    } catch (downloadError) {
      setError(
        downloadError instanceof Error
          ? downloadError.message
          : "No se pudo descargar el archivo.",
      );
    }
  };

  const deleteFile = async (file: StoredFile) => {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/files", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: file.id }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "No se pudo eliminar.");
      await loadFiles();
    } catch (deleteError) {
      setError(
        deleteError instanceof Error
          ? deleteError.message
          : "No se pudo eliminar el archivo.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="auth-shell">
      <section className="files-card">
        <header className="brand">
          <span className="brand-mark" aria-hidden="true">L</span>
          <span>ARCHIVOS</span>
          <nav className="account-link">
            <Link href="/">Volver</Link>
          </nav>
        </header>

        <h1>Mis archivos</h1>
        <label className="file-picker">
          {busy ? "Registrando..." : "Seleccionar archivo"}
          <input
            type="file"
            disabled={busy}
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) registerFile(file);
            }}
          />
        </label>

        {error && <p className="status error" role="alert">{error}</p>}
          {busy && (
            <p className="status" role="status">
              Cargando archivo: {uploadProgress}%
            </p>
          )}

        <div className="file-list">
          {files.map((file) => (
            <article key={file.id}>
              <div>
                <strong>{file.name}</strong>
                <span>{file.mimeType}</span>
              </div>
              <div className="file-actions">
                <span>{Math.max(1, Math.ceil(Number(file.sizeBytes) / 1024))} KB</span>
                {file.uploadComplete ? (
                  <button type="button" onClick={() => downloadFile(file)}>Descargar</button>
                ) : (
                  <span>Carga incompleta</span>
                )}
                <button type="button" onClick={() => deleteFile(file)}>Eliminar</button>
              </div>
            </article>
          ))}
          {!files.length && !error && <p>Aún no tienes archivos registrados.</p>}
        </div>
      </section>
    </main>
  );
}
