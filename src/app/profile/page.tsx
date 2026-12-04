"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { authClient } from "@/lib/auth-client";

type GoogleDriveStatus = {
  canManage: boolean;
  configured: boolean;
  connected: boolean;
  accountEmail: string | null;
};

export default function ProfilePage() {
  const router = useRouter();
  const { data: session, isPending } = authClient.useSession();
  const [driveStatus, setDriveStatus] = useState<GoogleDriveStatus | null>(null);
  const [driveError, setDriveError] = useState("");
  const [driveMessage, setDriveMessage] = useState("");
  const [driveBusy, setDriveBusy] = useState(false);

  useEffect(() => {
    let active = true;
    const result = new URLSearchParams(window.location.search).get("drive");

    fetch("/api/storage/google", { cache: "no-store" })
      .then(async (response) => {
        const data = await response.json();
        if (!active) return;
        if (response.ok) setDriveStatus(data);
        if (result === "connected") {
          setDriveMessage("Google Drive quedó conectado a LIBRECORD.");
        } else if (result === "error" || !response.ok) {
          setDriveError(
            "No se pudo conectar Google Drive. Revisa la configuración e inténtalo otra vez.",
          );
        }
      })
      .catch(() => {
        if (active) setDriveError("No se pudo consultar la conexión de Google Drive.");
      });

    return () => {
      active = false;
    };
  }, []);

  if (isPending) {
    return (
      <main className="auth-shell">
        <section className="auth-card">Cargando perfil...</section>
      </main>
    );
  }

  if (!session?.user) {
    router.replace("/login");
    return null;
  }

  const signOut = async () => {
    await authClient.signOut();
    router.replace("/");
    router.refresh();
  };

  const disconnectDrive = async () => {
    setDriveBusy(true);
    setDriveError("");
    try {
      const response = await fetch("/api/storage/google", { method: "DELETE" });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "No se pudo desconectar Google Drive.");
      }
      setDriveStatus((status) =>
        status ? { ...status, connected: false, accountEmail: null } : status,
      );
    } catch (disconnectError) {
      setDriveError(
        disconnectError instanceof Error
          ? disconnectError.message
          : "No se pudo desconectar Google Drive.",
      );
    } finally {
      setDriveBusy(false);
    }
  };

  return (
    <main className="auth-shell">
      <section className="auth-card">
        <header className="brand">
          <span className="brand-mark" aria-hidden="true">L</span>
          <span>LIBRECORD</span>
        </header>
        <h1>{session.user.name}</h1>
        <p>{session.user.email}</p>
        {driveStatus?.canManage && (
          <section className="drive-settings" aria-labelledby="drive-heading">
            <h2 id="drive-heading">Almacenamiento</h2>
            {driveMessage && <p className="status">{driveMessage}</p>}
            {driveStatus.connected ? (
              <>
                <p>Google Drive conectado: {driveStatus.accountEmail}</p>
                <button
                  type="button"
                  className="secondary"
                  disabled={driveBusy}
                  onClick={disconnectDrive}
                >
                  {driveBusy ? "Desconectando..." : "Desconectar Google Drive"}
                </button>
              </>
            ) : driveStatus.configured ? (
              <>
                <p>Conecta tu Google Drive para guardar aquí los archivos de LIBRECORD.</p>
                <a className="primary drive-connect" href="/api/storage/google/connect">
                  Conectar Google Drive
                </a>
              </>
            ) : (
              <p>Configura las variables de OAuth de Google Drive en el servidor.</p>
            )}
            {driveError && <p className="status error" role="alert">{driveError}</p>}
          </section>
        )}
        <button type="button" className="primary" onClick={signOut}>
          Cerrar sesión
        </button>
        <Link className="auth-switch" href="/">
          Volver a llamadas
        </Link>
      </section>
    </main>
  );
}
