"use client";

import { useId, useMemo, useRef, useState } from "react";
import { normalizar } from "@/lib/util";

type Props = {
  valor: string;
  onChange: (v: string) => void;
  opcoes: string[];
  placeholder?: string;
  /** Mostra "Usar “texto”" quando não existe opção igual. */
  permitirNovo?: boolean;
  max?: number;
};

/** Campo onde se digita e as opções que combinam aparecem numa lista logo abaixo. */
export default function BuscaDigitavel({ valor, onChange, opcoes, placeholder, permitirNovo, max = 8 }: Props) {
  const [aberto, setAberto] = useState(false);
  const [ativo, setAtivo] = useState(0);
  const idLista = useId();
  const caixa = useRef<HTMLDivElement>(null);

  const filtradas = useMemo(() => {
    const q = normalizar(valor);
    const unicas = [...new Set(opcoes.filter(Boolean))];
    return (q ? unicas.filter((o) => normalizar(o).includes(q)) : unicas).slice(0, max);
  }, [valor, opcoes, max]);

  const igual = filtradas.some((o) => normalizar(o) === normalizar(valor));
  const itens = [...filtradas];
  if (permitirNovo && valor.trim() && !igual) itens.push(valor.trim());

  function escolher(v: string) {
    onChange(v);
    setAberto(false);
  }

  return (
    <div
      className="busca"
      ref={caixa}
      onBlur={(e) => {
        if (!caixa.current?.contains(e.relatedTarget as Node)) setAberto(false);
      }}
    >
      <input
        value={valor}
        placeholder={placeholder}
        role="combobox"
        aria-expanded={aberto}
        aria-controls={idLista}
        autoComplete="off"
        onFocus={() => setAberto(true)}
        onChange={(e) => {
          onChange(e.target.value);
          setAberto(true);
          setAtivo(0);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") { e.preventDefault(); setAberto(true); setAtivo((a) => Math.min(a + 1, itens.length - 1)); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setAtivo((a) => Math.max(a - 1, 0)); }
          else if (e.key === "Enter" && aberto && itens[ativo]) { e.preventDefault(); escolher(itens[ativo]); }
          else if (e.key === "Escape") setAberto(false);
        }}
      />
      {aberto && itens.length > 0 && (
        <ul className="busca-lista" id={idLista} role="listbox">
          {itens.map((o, i) => (
            <li
              key={o + i}
              role="option"
              aria-selected={i === ativo}
              className={i === ativo ? "ativo" : ""}
              tabIndex={-1}
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setAtivo(i)}
              onClick={() => escolher(o)}
            >
              {permitirNovo && i === filtradas.length ? <>Usar “<b>{o}</b>”</> : o}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
