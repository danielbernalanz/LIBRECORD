"use client";

import Link from "next/link";
import { useRef, useState } from "react";

export default function TransferPage() {
  const [code, setCode] = useState("");
  const [file, setFile] = useState<globalThis.File | null>(null);
  const [status, setStatus] = useState("Listo");
  const [error, setError] = useState("");
  const [progress, setProgress] = useState(0);
  const peerRef = useRef<RTCPeerConnection | null>(null);
  const channelRef = useRef<RTCDataChannel | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const postTransfer = async (body: Record<string, unknown>) => {
    const response = await fetch("/api/transfers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Error de transferencia.");
  };

  const getTransfer = async (transferCode: string) => {
    const response = await fetch(
      `/api/transfers?code=${encodeURIComponent(transferCode)}`,
      { cache: "no-store" },
    );
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Error de transferencia.");
    return data;
  };

  const stopPolling = () => {
    if (pollRef.current) clearInterval(pollRef.current);
  };

  const setupPeer = (transferCode: string, role: "sender" | "receiver") => {
    const peer = new RTCPeerConnection({
      iceServers: [
        { urls: "stun:stun.l.google.com:19302" },
        { urls: "stun:stun.cloudflare.com:3478" },
      ],
    });
    peer.onicecandidate = (event) => {
      if (!event.candidate) return;
      postTransfer({
        action: "candidate",
        code: transferCode,
        role,
        candidate: event.candidate.candidate,
      }).catch(console.error);
    };
    peerRef.current = peer;
    return peer;
  };

  const createTransfer = async () => {
    setError("");
    if (!file) {
      setError("Selecciona un archivo.");
      return;
    }
    const transferCode =
      code.trim().toUpperCase() ||
      crypto.randomUUID().replaceAll("-", "").slice(0, 8).toUpperCase();
    setCode(transferCode);
    setStatus("Preparando...");

    try {
      await postTransfer({
        action: "create",
        code: transferCode,
        fileName: file.name,
        mimeType: file.type,
        fileSizeBytes: file.size,
      });
      const peer = setupPeer(transferCode, "sender");
      const channel = peer.createDataChannel("librecord-transfer", {
        ordered: true,
      });
      channel.binaryType = "arraybuffer";
      channelRef.current = channel;
      channel.onopen = async () => {
        const chunkSize = 64 * 1024;
        let offset = 0;
        while (offset < file.size) {
          if (channel.bufferedAmount > 1024 * 1024) {
            await new Promise((resolve) => setTimeout(resolve, 20));
            continue;
          }
          const chunk = await file.slice(offset, offset + chunkSize).arrayBuffer();
          channel.send(chunk);
          offset += chunkSize;
          setProgress(Math.min(100, Math.round((offset / file.size) * 100)));
        }
        channel.send(JSON.stringify({ type: "complete", name: file.name }));
        setStatus("Archivo enviado");
      };

      const offer = await peer.createOffer();
      await peer.setLocalDescription(offer);
      await postTransfer({
        action: "offer",
        code: transferCode,
        sdp: offer.sdp,
      });

      pollRef.current = setInterval(async () => {
        try {
          const transfer = await getTransfer(transferCode);
          if (transfer.answerSdp && !peer.currentRemoteDescription) {
            await peer.setRemoteDescription({
              type: "answer",
              sdp: transfer.answerSdp,
            });
          }
          for (const candidate of transfer.answerCandidates || []) {
            await peer.addIceCandidate({
              candidate,
              sdpMid: "0",
              sdpMLineIndex: 0,
            });
          }
        } catch (pollError) {
          console.error(pollError);
        }
      }, 1000);
    } catch (transferError) {
      setError(
        transferError instanceof Error
          ? transferError.message
          : "No se pudo preparar la transferencia.",
      );
      setStatus("Error");
    }
  };

  const joinTransfer = async () => {
    setError("");
    const transferCode = code.trim().toUpperCase();
    if (!transferCode) {
      setError("Introduce el código.");
      return;
    }
    setStatus("Descargando...");
    try {
      const transfer = await getTransfer(transferCode);
      if (!transfer.offerSdp) throw new Error("La transferencia aún no está lista.");
      const peer = setupPeer(transferCode, "receiver");
      const chunks: ArrayBuffer[] = [];
      let received = 0;
      const total = Number(transfer.fileSizeBytes || 0);
      let fileName = transfer.fileName || "archivo-librecord";

      peer.ondatachannel = (event) => {
        event.channel.binaryType = "arraybuffer";
        channelRef.current = event.channel;
        event.channel.onmessage = (message) => {
          if (typeof message.data === "string") {
            const messageData = JSON.parse(message.data);
            if (messageData.type === "complete") {
              fileName = messageData.name || fileName;
              const blob = new Blob(chunks);
              const url = URL.createObjectURL(blob);
              const anchor = document.createElement("a");
              anchor.href = url;
              anchor.download = fileName;
              anchor.click();
              URL.revokeObjectURL(url);
              setProgress(100);
              setStatus("Archivo recibido");
            }
            return;
          }
          chunks.push(message.data);
          received += message.data.byteLength;
          if (total) {
            setProgress(Math.min(100, Math.round((received / total) * 100)));
          }
        };
      };

      await peer.setRemoteDescription({
        type: "offer",
        sdp: transfer.offerSdp,
      });
      for (const candidate of transfer.offerCandidates || []) {
        await peer.addIceCandidate({
          candidate,
          sdpMid: "0",
          sdpMLineIndex: 0,
        });
      }
      const answer = await peer.createAnswer();
      await peer.setLocalDescription(answer);
      await postTransfer({
        action: "answer",
        code: transferCode,
        sdp: answer.sdp,
      });
    } catch (transferError) {
      setError(
        transferError instanceof Error
          ? transferError.message
          : "No se pudo recibir el archivo.",
      );
      setStatus("Error");
    }
  };

  const endTransfer = async () => {
    stopPolling();
    if (code) {
      try {
        await postTransfer({ action: "end", code });
      } catch {
        // The connection is still closed locally below.
      }
    }
    channelRef.current?.close();
    peerRef.current?.close();
  };

  return (
    <main className="auth-shell">
      <section className="files-card">
        <header className="brand">
          <span className="brand-mark" aria-hidden="true">L</span>
          <span>TRANSFERENCIA</span>
          <nav className="account-link"><Link href="/">Volver</Link></nav>
        </header>
        <h1>Enviar archivo</h1>
        <label className="room-panel">
          Código
          <input
            value={code}
            onChange={(event) =>
              setCode(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8))
            }
            placeholder="ABCD1234"
          />
        </label>
        <label className="file-picker">
          {file ? file.name : "Seleccionar archivo"}
          <input
            type="file"
            onChange={(event) => setFile(event.target.files?.[0] || null)}
          />
        </label>
        <div className="actions">
          <button type="button" className="primary" onClick={createTransfer}>Enviar</button>
          <button type="button" className="secondary" onClick={joinTransfer}>Recibir</button>
        </div>
        <div className="progress-track" role="progressbar" aria-valuenow={progress}>
          <span style={{ width: `${progress}%` }} />
        </div>
        <p className="status">{status}: {progress}%</p>
        {error && <p className="status error" role="alert">{error}</p>}
        <button type="button" className="secondary" onClick={endTransfer}>Cerrar transferencia</button>
      </section>
    </main>
  );
}
