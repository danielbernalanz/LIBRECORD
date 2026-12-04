"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";

export default function BrowserPage() {
  const [address, setAddress] = useState("https://");
  const [frameUrl, setFrameUrl] = useState("");

  const navigate = (event: FormEvent) => {
    event.preventDefault();
    try {
      const url = new URL(address);
      if (url.protocol !== "http:" && url.protocol !== "https:") return;
      setFrameUrl(url.toString());
    } catch {
      setFrameUrl("");
    }
  };

  return (
    <main className="browser-shell">
      <header className="browser-bar">
        <Link href="/">LIBRECORD</Link>
        <form onSubmit={navigate}>
          <input
            value={address}
            onChange={(event) => setAddress(event.target.value)}
            aria-label="Dirección web"
          />
          <button type="submit">Ir</button>
        </form>
      </header>
      {frameUrl ? (
        <iframe
          title="Navegador integrado"
          src={frameUrl}
          sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
        />
      ) : (
        <section className="browser-empty">
          <h1>Navegador integrado</h1>
          <p>Los sitios pueden impedir que se muestren dentro de un iframe.</p>
        </section>
      )}
    </main>
  );
}
