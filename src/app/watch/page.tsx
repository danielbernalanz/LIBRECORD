"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

export default function WatchPage() {
  const [code, setCode] = useState("");
  const [title, setTitle] = useState("Noche de cine");
  const [sourceUrl, setSourceUrl] = useState("");
  const [playbackTime, setPlaybackTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [error, setError] = useState("");
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const postWatch = async (body: Record<string, unknown>) => {
    const response = await fetch("/api/watch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Error en Watch.");
  };

  useEffect(() => () => {
    if (pollRef.current) clearInterval(pollRef.current);
  }, []);

  const createRoom = async () => {
    setError("");
    const roomCode =
      code.trim().toUpperCase() ||
      crypto.randomUUID().replaceAll("-", "").slice(0, 8).toUpperCase();
    setCode(roomCode);
    try {
      await postWatch({ action: "create", code: roomCode, title, sourceUrl });
      startPolling(roomCode);
    } catch (watchError) {
      setError(watchError instanceof Error ? watchError.message : "No se pudo crear.");
    }
  };

  const joinRoom = async () => {
    setError("");
    const roomCode = code.trim().toUpperCase();
    if (!roomCode) {
      setError("Introduce el código.");
      return;
    }
    try {
      const response = await fetch(`/api/watch?code=${encodeURIComponent(roomCode)}`, {
        cache: "no-store",
      });
      const room = await response.json();
      if (!response.ok) throw new Error(room.error || "Sala no encontrada.");
      setTitle(room.title);
      setSourceUrl(room.sourceUrl || "");
      setPlaybackTime(Number(room.playbackTime || 0));
      setIsPlaying(room.isPlaying);
      startPolling(roomCode);
    } catch (watchError) {
      setError(watchError instanceof Error ? watchError.message : "No se pudo unir.");
    }
  };

  const startPolling = (roomCode: string) => {
    if (pollRef.current) clearInterval(pollRef.current);
    pollRef.current = setInterval(async () => {
      try {
        const response = await fetch(`/api/watch?code=${encodeURIComponent(roomCode)}`, {
          cache: "no-store",
        });
        if (!response.ok) return;
        const room = await response.json();
        setTitle(room.title);
        setSourceUrl(room.sourceUrl || "");
        setPlaybackTime(Number(room.playbackTime || 0));
        setIsPlaying(room.isPlaying);
      } catch {
        // Keep the current room state while retrying.
      }
    }, 1500);
  };

  const sync = async (nextPlaying = isPlaying, nextTime = playbackTime) => {
    if (!code) return;
    await postWatch({
      action: "sync",
      code,
      sourceUrl,
      playbackTime: nextTime,
      isPlaying: nextPlaying,
    }).catch(console.error);
  };

  return (
    <main className="auth-shell">
      <section className="files-card">
        <header className="brand">
          <span className="brand-mark" aria-hidden="true">L</span>
          <span>WATCH</span>
          <nav className="account-link"><Link href="/">Volver</Link></nav>
        </header>
        <h1>{title}</h1>
        <label className="room-panel">
          Código
          <input
            value={code}
            onChange={(event) => setCode(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8))}
            placeholder="ABCD1234"
          />
        </label>
        <label className="room-panel">
          Título
          <input value={title} onChange={(event) => setTitle(event.target.value)} />
        </label>
        <label className="room-panel">
          URL compatible
          <input value={sourceUrl} onChange={(event) => setSourceUrl(event.target.value)} placeholder="https://..." />
        </label>
        <div className="actions">
          <button type="button" className="primary" onClick={createRoom}>Crear sala</button>
          <button type="button" className="secondary" onClick={joinRoom}>Unirme</button>
        </div>
        <div className="actions">
          <button
            type="button"
            className="secondary"
            onClick={() => {
              const next = !isPlaying;
              setIsPlaying(next);
              sync(next);
            }}
          >
            {isPlaying ? "Pausar" : "Reproducir"}
          </button>
          <button type="button" className="secondary" onClick={() => sync(isPlaying, playbackTime + 10)}>
            +10 segundos
          </button>
        </div>
        {error && <p className="status error" role="alert">{error}</p>}
      </section>
    </main>
  );
}
