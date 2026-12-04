"use client";

import { useRef, useState } from "react";

type CallState = "idle" | "calling" | "joined" | "connected" | "ended";

export default function Home() {
  const [roomCode, setRoomCode] = useState("");
  const [state, setState] = useState<CallState>("idle");
  const [error, setError] = useState("");
  const [muted, setMuted] = useState(false);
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
    );
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "No se pudo leer la sala.");
    return data;
  };

  const createPeer = (role: "caller" | "callee") => {
    const peer = new RTCPeerConnection({
      iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
    });

    peer.onicecandidate = async (event) => {
      if (!event.candidate || !roomCode) return;
      try {
        await postCall({
          action: "candidate",
          roomCode: roomCode.toUpperCase(),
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
      if (peer.connectionState === "failed" || peer.connectionState === "disconnected") {
        setError("Se perdió la conexión de la llamada.");
      }
    };

    peerRef.current = peer;
    return peer;
  };

  const getMicrophone = async () => {
    return navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        channelCount: 1,
      },
      video: false,
    });
  };

  const addCandidates = async (
    peer: RTCPeerConnection,
    candidates: string[],
  ) => {
    for (const candidate of candidates) {
      if (knownCandidatesRef.current.has(candidate)) continue;
      knownCandidatesRef.current.add(candidate);
      await peer.addIceCandidate({ candidate, sdpMid: "0", sdpMLineIndex: 0 });
    }
  };

  const startCall = async () => {
    setError("");
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("Este navegador no permite llamadas de audio.");
      }

      const code =
        roomCode.trim().toUpperCase() ||
        Math.random().toString(36).slice(2, 8).toUpperCase();
      setRoomCode(code);
      setState("calling");

      const stream = await getMicrophone();
      streamRef.current = stream;
      const peer = createPeer("caller");
      stream.getTracks().forEach((track) => peer.addTrack(track, stream));

      await postCall({ action: "create", roomCode: code });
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
          if (room.answerCandidates?.length) {
            await addCandidates(peer, room.answerCandidates);
          }
        } catch (pollError) {
          console.error(pollError);
        }
      }, 1000);
    } catch (startError) {
      setError(
        startError instanceof Error
          ? startError.message
          : "No se pudo iniciar la llamada.",
      );
      setState("idle");
    }
  };

  const joinCall = async () => {
    setError("");
    const code = roomCode.trim().toUpperCase();
    if (!code) {
      setError("Introduce el código de la llamada.");
      return;
    }

    try {
      const stream = await getMicrophone();
      streamRef.current = stream;
      const peer = createPeer("callee");
      stream.getTracks().forEach((track) => peer.addTrack(track, stream));

      const room = await getCall(code);
      if (!room.offerSdp) throw new Error("La sala aún no tiene una llamada.");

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
      setError(
        joinError instanceof Error
          ? joinError.message
          : "No se pudo unir a la llamada.",
      );
      setState("idle");
    }
  };

  const endCall = () => {
    if (pollRef.current) clearInterval(pollRef.current);
    peerRef.current?.close();
    streamRef.current?.getTracks().forEach((track) => track.stop());
    peerRef.current = null;
    streamRef.current = null;
    knownCandidatesRef.current.clear();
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

  return (
    <main style={{ maxWidth: 720, margin: "0 auto", padding: "4rem 1.5rem" }}>
      <h1>LIBRECORD llamada</h1>
      <p>
        Supresión de ruido, cancelación de eco y ganancia automática del
        navegador.
      </p>

      <section style={{ display: "grid", gap: "1rem", marginTop: "2rem" }}>
        <label htmlFor="room-code">Código de la sala</label>
        <input
          id="room-code"
          value={roomCode}
          onChange={(event) => setRoomCode(event.target.value.toUpperCase())}
          placeholder="Ej. 4K7P2M"
          maxLength={8}
          style={{ padding: "0.75rem", fontSize: "1rem" }}
        />

        {state === "idle" || state === "ended" ? (
          <div style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap" }}>
            <button type="button" onClick={startCall}>
              Crear llamada
            </button>
            <button type="button" onClick={joinCall}>
              Unirme
            </button>
          </div>
        ) : (
          <div style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap" }}>
            <button type="button" onClick={toggleMute}>
              {muted ? "Activar micrófono" : "Silenciar"}
            </button>
            <button type="button" onClick={endCall}>
              Colgar
            </button>
          </div>
        )}
      </section>

      {roomCode && state !== "idle" && (
        <p>
          Comparte el código: <strong>{roomCode}</strong>
        </p>
      )}
      {error && <p role="alert">{error}</p>}

      <audio ref={remoteAudioRef} autoPlay />
    </main>
  );
}
