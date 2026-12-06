"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { configurado, supabase } from "@/lib/supabase";

/** Mostra o login enquanto não houver sessão; depois, a barra do topo + conteúdo. */
export default function Protegido({ children }: { children: ReactNode }) {
  const [sessao, setSessao] = useState<Session | null | undefined>(undefined);
  const caminho = usePathname();

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSessao(data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSessao(s));
    return () => data.subscription.unsubscribe();
  }, []);

  if (!configurado) {
    return (
      <div className="centro">
        <div className="cartao">
          <h1>Localiza ACS</h1>
          <p>Configure <code>NEXT_PUBLIC_SUPABASE_URL</code> e <code>NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY</code> no arquivo <code>.env.local</code> (dentro da pasta painel) e reinicie o <code>npm run dev</code>.</p>
        </div>
      </div>
    );
  }
  if (sessao === undefined) return <div className="centro">Carregando…</div>;
  if (!sessao) return <Login />;

  return (
    <div className="app">
      <header className="topo">
        <strong>Localiza ACS</strong>
        <nav>
          <Link href="/" className={caminho === "/" ? "atual" : ""}>Mapa</Link>
          <Link href="/tablets" className={caminho === "/tablets" ? "atual" : ""}>Tablets e expediente</Link>
        </nav>
        <span className="usuario">{sessao.user.email}</span>
        <button className="link" onClick={() => supabase.auth.signOut()}>Sair</button>
      </header>
      <main className="conteudo">{children}</main>
    </div>
  );
}

function Login() {
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [entrando, setEntrando] = useState(false);

  return (
    <div className="centro">
      <form
        className="cartao login"
        onSubmit={async (e) => {
          e.preventDefault();
          setEntrando(true);
          setErro(null);
          const { error } = await supabase.auth.signInWithPassword({ email, password: senha });
          if (error) setErro("E-mail ou senha incorretos.");
          setEntrando(false);
        }}
      >
        <h1>Localiza ACS</h1>
        <p className="suave">Painel do controlador</p>
        <label>E-mail<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus /></label>
        <label>Senha<input type="password" value={senha} onChange={(e) => setSenha(e.target.value)} required /></label>
        {erro && <p className="erro">{erro}</p>}
        <button className="primario" disabled={entrando}>{entrando ? "Entrando…" : "Entrar"}</button>
      </form>
    </div>
  );
}
