"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

type StoredFile = {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: string;
  storageProvider: string;
  visibility: string;
  createdAt: string;
};

export default function FilesPage() {
  const [files, setFiles] = useState<StoredFile[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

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
      await loadFiles();
    } catch (fileError) {
      setError(
        fileError instanceof Error
          ? fileError.message
          : "No se pudo registrar el archivo.",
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

        <div className="file-list">
          {files.map((file) => (
            <article key={file.id}>
              <div>
                <strong>{file.name}</strong>
                <span>{file.mimeType}</span>
              </div>
              <span>{Math.max(1, Math.ceil(Number(file.sizeBytes) / 1024))} KB</span>
            </article>
          ))}
          {!files.length && !error && <p>Aún no tienes archivos registrados.</p>}
        </div>
      </section>
    </main>
  );
}
