"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";

import { authClient } from "@/lib/auth-client";

type CallState = "idle" | "calling" | "joined" | "connected" | "ended";

export default function Home() {
  const [roomCode, setRoomCode] = useState("");
  const [state, setState] = useState<CallState>("idle");
  const [error, setError] = useState("");
  const [muted, setMuted] = useState(false);
  const [busy, setBusy] = useState(false);
  const { data: session, isPending: isSessionPending } =
    authClient.useSession();
  const peerRef = useRef<RTCPeerConnection | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const knownCandidatesRef = useRef(new Set<string>());

  const postCall = async (body: Record<string, unknown>) => {
    const response = await fetch("/api/calls", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "No se pudo usar la sala.");
    return data;
  };

  const getCall = async (code: string) => {
    const response = await fetch(
      `/api/calls?roomCode=${encodeURIComponent(code.toUpperCase())}`,
      { cache: "no-store" },
    );
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "No se pudo leer la sala.");
    return data;
  };

  const stopPolling = () => {
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
  };

  const cleanupConnection = () => {
    stopPolling();
    peerRef.current?.close();
    streamRef.current?.getTracks().forEach((track) => track.stop());
    peerRef.current = null;
    streamRef.current = null;
    knownCandidatesRef.current.clear();
  };

  useEffect(
    () => () => {
      if (pollRef.current) clearInterval(pollRef.current);
      peerRef.current?.close();
      streamRef.current?.getTracks().forEach((track) => track.stop());
    },
    [],
  );

  const createPeer = (code: string, role: "caller" | "callee") => {
    const peer = new RTCPeerConnection({
      iceServers: [
        { urls: "stun:stun.l.google.com:19302" },
        { urls: "stun:stun.cloudflare.com:3478" },
      ],
    });

    peer.onicecandidate = async (event) => {
      if (!event.candidate) return;
      try {
        await postCall({
          action: "candidate",
          roomCode: code,
          role,
          candidate: event.candidate.candidate,
        });
      } catch (candidateError) {
        console.error(candidateError);
      }
    };

    peer.ontrack = (event) => {
      if (remoteAudioRef.current) {
        remoteAudioRef.current.srcObject = event.streams[0];
      }
    };

    peer.onconnectionstatechange = () => {
      if (peer.connectionState === "connected") setState("connected");
      if (
        peer.connectionState === "failed" ||
        peer.connectionState === "closed"
      ) {
        setError("La llamada terminó o no pudo establecerse.");
        if (peer.connectionState === "closed") setState("ended");
      }
    };

    peerRef.current = peer;
    return peer;
  };

  const getMicrophone = () =>
    navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        channelCount: 1,
      },
      video: false,
    });

  const addCandidates = async (
    peer: RTCPeerConnection,
    candidates: string[],
  ) => {
    for (const candidate of candidates) {
      if (knownCandidatesRef.current.has(candidate)) continue;
      knownCandidatesRef.current.add(candidate);
      await peer.addIceCandidate({
        candidate,
        sdpMid: "0",
        sdpMLineIndex: 0,
      });
    }
  };

  const createRoomCode = () =>
    crypto.randomUUID().replaceAll("-", "").slice(0, 8).toUpperCase();

  const startCall = async () => {
    setError("");
    setBusy(true);
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("Este navegador no permite llamadas de audio.");
      }

      const code = roomCode.trim().toUpperCase() || createRoomCode();
      setRoomCode(code);
      setState("calling");

      await postCall({ action: "create", roomCode: code });
      const stream = await getMicrophone();
      streamRef.current = stream;
      const peer = createPeer(code, "caller");
      stream.getTracks().forEach((track) => peer.addTrack(track, stream));

      const offer = await peer.createOffer();
      await peer.setLocalDescription(offer);
      await postCall({ action: "offer", roomCode: code, sdp: offer.sdp });

      pollRef.current = setInterval(async () => {
        try {
          const room = await getCall(code);
          if (room.answerSdp && !peer.currentRemoteDescription) {
            await peer.setRemoteDescription({
              type: "answer",
              sdp: room.answerSdp,
            });
          }
          await addCandidates(peer, room.answerCandidates || []);
        } catch (pollError) {
          console.error(pollError);
        }
      }, 1000);
    } catch (startError) {
      cleanupConnection();
      setError(
        startError instanceof Error
          ? startError.message
          : "No se pudo iniciar la llamada.",
      );
      setState("idle");
    } finally {
      setBusy(false);
    }
  };

  const joinCall = async () => {
    setError("");
    const code = roomCode.trim().toUpperCase();
    if (!code) {
      setError("Introduce el código de la llamada.");
      return;
    }

    setBusy(true);
    try {
      const room = await getCall(code);
      if (!room.offerSdp) throw new Error("La sala aún no tiene una llamada.");

      const stream = await getMicrophone();
      streamRef.current = stream;
      const peer = createPeer(code, "callee");
      stream.getTracks().forEach((track) => peer.addTrack(track, stream));

      await peer.setRemoteDescription({ type: "offer", sdp: room.offerSdp });
      await addCandidates(peer, room.offerCandidates || []);
      const answer = await peer.createAnswer();
      await peer.setLocalDescription(answer);
      await postCall({ action: "answer", roomCode: code, sdp: answer.sdp });
      setState("joined");

      pollRef.current = setInterval(async () => {
        try {
          const latest = await getCall(code);
          await addCandidates(peer, latest.offerCandidates || []);
        } catch (pollError) {
          console.error(pollError);
        }
      }, 1000);
    } catch (joinError) {
      cleanupConnection();
      setError(
        joinError instanceof Error
          ? joinError.message
          : "No se pudo unir a la llamada.",
      );
      setState("idle");
    } finally {
      setBusy(false);
    }
  };

  const endCall = async () => {
    const code = roomCode.trim().toUpperCase();
    if (code) {
      try {
        await postCall({ action: "end", roomCode: code });
      } catch (endError) {
        console.error(endError);
      }
    }
    cleanupConnection();
    setMuted(false);
    setState("ended");
  };

  const toggleMute = () => {
    const nextMuted = !muted;
    streamRef.current?.getAudioTracks().forEach((track) => {
      track.enabled = !nextMuted;
    });
    setMuted(nextMuted);
  };

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(roomCode);
    } catch {
      setError("No se pudo copiar el código.");
    }
  };

  const inCall = state === "calling" || state === "joined" || state === "connected";

  return (
    <main className="call-shell">
      <section className="call-card" aria-labelledby="call-title">
        <header className="brand">
          <span className="brand-mark" aria-hidden="true">L</span>
          <span>LIBRECORD</span>
          <nav className="account-link">
            {isSessionPending ? (
              <span>Cargando</span>
            ) : session?.user ? (
              <Link href="/profile">{session.user.name || "Perfil"}</Link>
            ) : (
              <Link href="/login">Entrar</Link>
            )}
          </nav>
        </header>

        <div className="call-copy">
          <p className="eyebrow">LLAMADA SEGURA</p>
          <h1 id="call-title">
            {inCall ? "Conectando con tu amigo" : "Habla sin complicaciones"}
          </h1>
          <p>
            Audio directo, cancelación de eco y supresión de ruido integrada
            en el navegador.
          </p>
        </div>

        <div className="room-panel">
          <label htmlFor="room-code">Código de la llamada</label>
          <div className="code-row">
            <input
              id="room-code"
              value={roomCode}
              onChange={(event) =>
                setRoomCode(
                  event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""),
                )
              }
              placeholder="ABCD1234"
              maxLength={8}
              autoComplete="off"
              disabled={inCall}
            />
            {roomCode && (
              <button
                type="button"
                className="icon-button"
                onClick={copyCode}
                aria-label="Copiar código"
                title="Copiar código"
              >
                Copiar
              </button>
            )}
          </div>

          <nav className="module-links" aria-label="Módulos">
            <Link href="/files">Archivos</Link>
            <Link href="/transfer">Transferir</Link>
            <Link href="/watch">Watch</Link>
            <Link href="/browser">Navegador</Link>
          </nav>
        </div>

        {error && (
          <p className="status error" role="alert">
            {error}
          </p>
        )}

        {!inCall ? (
          <div className="actions">
            <button type="button" className="primary" onClick={startCall} disabled={busy}>
              {busy ? "Preparando..." : "Crear llamada"}
            </button>
            <button type="button" className="secondary" onClick={joinCall} disabled={busy}>
              Unirme
            </button>
          </div>
        ) : (
          <div className="actions">
            <button type="button" className="secondary" onClick={toggleMute}>
              {muted ? "Activar micrófono" : "Silenciar"}
            </button>
            <button type="button" className="hangup" onClick={endCall}>
              Colgar
            </button>
          </div>
        )}

        <p className={`connection-state ${state}`}>
          <span aria-hidden="true" />
          {state === "connected"
            ? "Llamada conectada"
            : state === "joined"
              ? "Unido a la llamada"
              : state === "calling"
                ? "Esperando a tu amigo"
                : "Listo para llamar"}
        </p>

        <audio ref={remoteAudioRef} autoPlay />
      </section>
    </main>
  );
}
