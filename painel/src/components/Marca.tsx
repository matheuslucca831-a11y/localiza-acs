import { MapPin } from 'lucide-react';

/** Marca do Localiza ACS (ícone + nome). claro = para fundo azul */
export function Marca({ claro = false, grande = false, className = '' }: { claro?: boolean; grande?: boolean; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <span className={`flex shrink-0 items-center justify-center rounded-2xl ${grande ? 'size-14' : 'size-10'} ${
        claro ? 'bg-white text-electric-cobalt' : 'bg-electric-cobalt text-white'} shadow-xs`}>
        <MapPin className={grande ? 'size-7' : 'size-5'} aria-hidden />
      </span>
      <span className="leading-tight">
        <span className={`block font-extrabold tracking-tight ${grande ? 'text-3xl' : 'text-lg'} ${claro ? 'text-white' : 'text-ink-charcoal'}`}>
          Localiza ACS
        </span>
        <span className={`block text-[11px] font-semibold uppercase tracking-wider ${claro ? 'text-powder-blue' : 'text-slate-gray'}`}>
          Tablets dos ACS | FSPSS
        </span>
      </span>
    </span>
  );
}
