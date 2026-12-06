'use client';

import { useEffect, useState } from 'react';
import Link, { useLinkStatus } from 'next/link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import { CheckCircle2, Loader2, LogOut, Menu, ShieldCheck, UserRound, WifiOff, X } from 'lucide-react';
import { sairDoSistema, usePerfil } from '@/lib/contextoPerfil';
import { rotasDo } from '@/lib/rotas';
import { PAPEIS, type Perfil } from '@/lib/types';
import { Marca } from '@/components/Marca';
import Recado from '@/components/Recado';

export const iniciais = (nome: string) => {
  const p = nome.trim().split(/\s+/).filter(Boolean);
  if (p.length === 0) return 'US';
  if (p.length === 1) return p[0].slice(0, 2).toUpperCase();
  return `${p[0][0]}${p[p.length - 1][0]}`.toUpperCase();
};

export default function Shell({ perfil, children }: { perfil: Perfil; children: React.ReactNode }) {
  const pathname = usePathname();
  const { minutosInatividade } = usePerfil();
  const [aberto, setAberto] = useState(false);
  const [online, setOnline] = useState(true);
  const itens = rotasDo(perfil.papel);
  const telaCheia = pathname === '/mapa';

  useEffect(() => {
    setOnline(navigator.onLine);
    const ligar = () => setOnline(true);
    const desligar = () => setOnline(false);
    window.addEventListener('online', ligar);
    window.addEventListener('offline', desligar);
    return () => {
      window.removeEventListener('online', ligar);
      window.removeEventListener('offline', desligar);
    };
  }, []);

  const itensMobile = itens.slice(0, 4);

  return (
    <div className="min-h-dvh bg-papel lg:grid lg:grid-cols-[17rem_minmax(0,1fr)]">
      {/* Barra superior no celular */}
      <header className="sticky top-0 z-30 flex h-16 items-center justify-between bg-electric-cobalt px-4 text-white shadow-md lg:hidden">
        <Marca claro />
        <button type="button" onClick={() => setAberto((v) => !v)} aria-expanded={aberto} aria-controls="menu-lateral"
          aria-label={aberto ? 'Fechar menu' : 'Abrir menu'}
          className="flex size-11 items-center justify-center rounded-xl bg-white/10 text-white hover:bg-white/20">
          {aberto ? <X className="size-6" /> : <Menu className="size-6" />}
        </button>
      </header>

      {aberto && <div role="presentation" onClick={() => setAberto(false)} className="fixed inset-0 z-40 bg-ink-charcoal/50 backdrop-blur-xs lg:hidden" />}

      {/* Menu lateral */}
      <aside id="menu-lateral"
        className={`fixed inset-y-0 left-0 z-50 flex w-72 flex-col border-r border-white/15 bg-electric-cobalt text-white transition-transform duration-200 ease-in-out
          lg:sticky lg:top-0 lg:h-dvh lg:w-auto lg:translate-x-0 ${aberto ? 'translate-x-0 shadow-2xl' : '-translate-x-full lg:shadow-none'}`}>
        <div className="flex items-center justify-between border-b border-white/10 p-5">
          <Link href="/mapa" onClick={() => setAberto(false)}><Marca claro /></Link>
          <button type="button" onClick={() => setAberto(false)} aria-label="Fechar menu"
            className="flex size-10 items-center justify-center rounded-xl bg-white/10 text-white hover:bg-white/20 lg:hidden">
            <X className="size-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3.5 py-3" aria-label="Menu principal">
          <p className="px-3 pb-2 text-[11px] font-bold uppercase tracking-wider text-powder-blue/70">Módulos</p>
          <ul className="space-y-1">
            {itens.map(({ path, titulo, icone: Icone, grupo }) => {
              const ativo = pathname === path || pathname.startsWith(path + '/');
              return (
                <li key={path}>
                  {grupo && <p className="px-3 pb-1.5 pt-3 text-[11px] font-bold uppercase tracking-wider text-powder-blue/70">{grupo}</p>}
                  <Link href={path} onClick={() => setAberto(false)} aria-current={ativo ? 'page' : undefined}
                    className={`flex min-h-[44px] items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm transition-all ${
                      ativo ? 'bg-white font-bold text-electric-cobalt shadow-md' : 'font-medium text-white/85 hover:bg-white/10 hover:text-white'}`}>
                    <Icone className={`size-4.5 shrink-0 ${ativo ? 'text-electric-cobalt' : 'text-powder-blue'}`} aria-hidden />
                    <span className="flex-1 truncate">{titulo}</span>
                    <IndicadorClique ativo={ativo} />
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        <div className="space-y-2 border-t border-white/15 bg-electric-cobalt p-3.5">
          <div className="flex items-center justify-between rounded-lg border border-white/10 bg-black/20 px-3 py-1.5 text-xs text-white/90 shadow-xs"
            title={`A sessão encerra sozinha depois de ${minutosInatividade} minutos sem uso`}>
            <div className="flex items-center gap-2">
              <ShieldCheck className="size-3.5 text-powder-blue" aria-hidden />
              <span className="text-[11px] font-medium text-white/90">Sessão protegida</span>
            </div>
            <span className="rounded-md bg-white/15 px-1.5 py-0.5 text-[10px] font-bold text-powder-blue">{minutosInatividade} min</span>
          </div>
          <div className="flex items-center gap-2 rounded-lg border border-white/10 bg-white/10 px-3 py-1.5 text-xs text-white shadow-xs">
            <UserRound className="size-3.5 shrink-0 text-powder-blue" aria-hidden />
            <span className="truncate text-[11px] font-bold">{PAPEIS[perfil.papel].rotulo}</span>
          </div>
          <div className="flex items-center gap-3 pt-1">
            <Link href="/conta" onClick={() => setAberto(false)} title="Minha conta"
              className="flex size-9 shrink-0 items-center justify-center rounded-full bg-white text-xs font-black text-electric-cobalt shadow-xs">
              {iniciais(perfil.nome)}
            </Link>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-bold text-white">{perfil.nome}</p>
              <p className="truncate text-[11px] text-powder-blue">{perfil.email}</p>
            </div>
            <button type="button" onClick={() => sairDoSistema()} aria-label="Sair do sistema" title="Sair do sistema"
              className="flex size-9 shrink-0 items-center justify-center rounded-lg text-powder-blue transition-colors hover:bg-white/10 hover:text-white">
              <LogOut className="size-4" aria-hidden />
            </button>
          </div>
        </div>
      </aside>

      <div className="flex min-h-dvh min-w-0 flex-col">
        {/* Barra superior no computador */}
        <header className="sticky top-0 z-20 hidden h-16 items-center justify-between border-b border-white/15 bg-electric-cobalt px-8 text-white shadow-md lg:flex">
          <p className="text-sm font-semibold text-white/90">
            {itens.find((r) => pathname === r.path || pathname.startsWith(r.path + '/'))?.descricao ?? ''}
          </p>
          <div className="flex items-center gap-3.5">
            {online ? (
              <div className="flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs">
                <CheckCircle2 className="size-3.5 text-emerald-400" aria-hidden />
                <span>Conectado</span>
              </div>
            ) : (
              <div className="flex items-center gap-1.5 rounded-full border border-white/30 bg-danger/90 px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs">
                <WifiOff className="size-3.5" aria-hidden />
                <span>Sem conexão</span>
              </div>
            )}
            <div className="ml-1 flex items-center rounded-xl border border-white/25 bg-white px-3 py-1.5 shadow-xs">
              <Image src="/header-brasoes.png" alt="SESAU, FSPSS e Governo Municipal de São Sebastião" width={640} height={132}
                className="h-6 w-auto object-contain" priority />
            </div>
          </div>
        </header>

        <main className={`min-w-0 flex-1 ${telaCheia ? 'p-0 pb-16 lg:p-4 lg:pb-4' : 'p-4 pb-24 sm:p-6 sm:pb-24 lg:p-8 lg:pb-8'}`}>{children}</main>
        <Recado />

        {/* Navegação inferior no celular (zona do polegar) */}
        <nav aria-label="Navegação rápida"
          className="fixed inset-x-0 bottom-0 z-30 flex h-16 items-center justify-around border-t border-linha bg-white/95 px-2 pb-[env(safe-area-inset-bottom)] shadow-lg backdrop-blur-md lg:hidden">
          {itensMobile.map(({ path, titulo, curto, icone: Icone }) => {
            const ativo = pathname === path || pathname.startsWith(path + '/');
            return (
              <Link key={path} href={path} aria-current={ativo ? 'page' : undefined}
                className={`relative flex min-h-[44px] min-w-[44px] flex-col items-center justify-center gap-0.5 rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  ativo ? 'font-semibold text-electric-cobalt' : 'text-slate-gray hover:text-ink-charcoal'}`}>
                <Icone className="size-5" aria-hidden />
                <span className="max-w-[4.5rem] truncate">{curto ?? titulo}</span>
              </Link>
            );
          })}
        </nav>
      </div>
    </div>
  );
}

/** Rodinha no item do menu clicado enquanto a tela abre */
function IndicadorClique({ ativo }: { ativo: boolean }) {
  const { pending } = useLinkStatus();
  return pending ? <Loader2 className={`size-3.5 shrink-0 animate-spin ${ativo ? 'text-electric-cobalt' : 'text-white'}`} aria-label="Abrindo" /> : null;
}
