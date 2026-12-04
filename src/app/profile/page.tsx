"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";

import { authClient } from "@/lib/auth-client";

export default function ProfilePage() {
  const router = useRouter();
  const { data: session, isPending } = authClient.useSession();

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

  return (
    <main className="auth-shell">
      <section className="auth-card">
        <header className="brand">
          <span className="brand-mark" aria-hidden="true">L</span>
          <span>LIBRECORD</span>
        </header>
        <h1>{session.user.name}</h1>
        <p>{session.user.email}</p>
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
