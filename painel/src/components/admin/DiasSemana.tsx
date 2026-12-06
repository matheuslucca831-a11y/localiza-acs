'use client';

import { DIAS } from '@/lib/tablets';

/** Dias da semana em pílulas (1 = segunda ... 7 = domingo) */
export default function DiasSemana({ dias, onChange }: { dias: number[]; onChange: (d: number[]) => void }) {
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label="Dias do expediente">
      {DIAS.map((d, i) => {
        const n = i + 1;
        const ativo = dias.includes(n);
        return (
          <button key={d} type="button" aria-pressed={ativo}
            onClick={() => onChange(ativo ? dias.filter((x) => x !== n) : [...dias, n].sort((a, b) => a - b))}
            className={`min-h-[40px] min-w-[52px] rounded-full px-3.5 text-xs font-semibold transition-all ${
              ativo ? 'bg-electric-cobalt text-white shadow-xs' : 'border border-linha bg-white text-mid-graphite hover:bg-faint-gray'}`}>
            {d}
          </button>
        );
      })}
    </div>
  );
}
