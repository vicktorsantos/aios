import * as React from "react";
import { cn } from "@/lib/utils";
import "./caramelo-animado.css";

/** Humores do Caramelo. A linguagem corporal de cada um está em docs/design/caramelo.md */
export type Humor = "calmo" | "feliz" | "atento" | "pensando" | "assustado" | "brincando" | "bocejando" | "dormindo";

const DESCRICAO: Record<Humor, string> = {
  calmo: "Caramelo sentado, tranquilo, balançando o rabo devagar",
  feliz: "Caramelo feliz, abanando o rabo com a língua de fora",
  atento: "Caramelo atento, com as orelhas em pé",
  pensando: "Caramelo inclinando a cabeça e farejando, enquanto a IA pensa",
  assustado: "Caramelo encolhido, com as orelhas baixas: algo deu errado",
  brincando: "Caramelo convidando para brincar",
  bocejando: "Caramelo bocejando",
  dormindo: "Caramelo cochilando",
};

const C = { pelo: "#C3784C", peloEscuro: "#A9643C", orelha: "#B86D43", creme: "#F6DEC6", tinta: "#13223A", coleira: "#344864", lingua: "#E07A86" };
const traco = { stroke: C.tinta, strokeWidth: 3.5, strokeLinejoin: "round" as const, strokeLinecap: "round" as const };

export function CarameloAnimado({
  humor = "calmo", tamanho = 160, className, aoCarinho,
}: { humor?: Humor; tamanho?: number; className?: string; aoCarinho?: () => void }) {
  return (
    <svg
      viewBox="0 0 200 220"
      width={tamanho}
      height={tamanho * 1.1}
      role="img"
      aria-label={DESCRICAO[humor]}
      data-humor={humor}
      onClick={aoCarinho}
      className={cn("dog shrink-0 select-none overflow-visible", aoCarinho && "cursor-pointer", className)}
    >
      <title>{DESCRICAO[humor]}</title>
      <ellipse cx="100" cy="208" rx="60" ry="7" fill={C.tinta} opacity="0.14" />

      <g className="corpo-todo p">
        {/* cauda (atrás do corpo) */}
        <g className="cauda p">
          <path d="M134 182 C150 176 162 162 166 140" fill="none" stroke={C.tinta} strokeWidth="17" strokeLinecap="round" />
          <path d="M134 182 C150 176 162 162 166 140" fill="none" stroke={C.pelo} strokeWidth="10" strokeLinecap="round" />
          <circle cx="166" cy="140" r="4.6" fill={C.creme} />
        </g>

        {/* traseiro sentado */}
        <ellipse cx="68" cy="186" rx="21" ry="17" fill={C.peloEscuro} {...traco} />
        <ellipse cx="132" cy="186" rx="21" ry="17" fill={C.peloEscuro} {...traco} />

        <g className="frente p">
          {/* corpo e peito */}
          <path d="M72 118 C62 148 60 178 66 202 L134 202 C140 178 138 148 128 118 Z" fill={C.pelo} {...traco} />
          <path d="M86 120 C82 146 87 168 100 176 C113 168 118 146 114 120 Z" fill={C.creme} />
          {/* patas da frente */}
          <path d="M83 150 L83 198" stroke={C.tinta} strokeWidth="17" strokeLinecap="round" />
          <path d="M83 150 L83 198" stroke={C.pelo} strokeWidth="10.5" strokeLinecap="round" />
          <path d="M117 150 L117 198" stroke={C.tinta} strokeWidth="17" strokeLinecap="round" />
          <path d="M117 150 L117 198" stroke={C.pelo} strokeWidth="10.5" strokeLinecap="round" />
          <ellipse cx="83" cy="201" rx="11" ry="6" fill={C.creme} {...traco} strokeWidth={3} />
          <ellipse cx="117" cy="201" rx="11" ry="6" fill={C.creme} {...traco} strokeWidth={3} />
          <path d="M80 199 v3 M86 199 v3 M114 199 v3 M120 199 v3" stroke={C.tinta} strokeWidth="1.6" strokeLinecap="round" />

          {/* coleira com plaquinha (identidade SOIA) */}
          <path d="M77 110 Q100 124 123 110" fill="none" stroke={C.coleira} strokeWidth="7" strokeLinecap="round" />
          <circle cx="100" cy="121" r="5" fill={C.creme} {...traco} strokeWidth={2.2} />

          {/* cabeça */}
          <g className="cabeca p">
            <path d="M64 70 C64 44 80 34 100 34 C120 34 136 44 136 70 C136 94 122 112 100 112 C78 112 64 94 64 70 Z" fill={C.pelo} {...traco} />
            {/* orelhas caídas (como no logo); giram na base para levantar ou abaixar */}
            <g className="orelha-e p">
              <path d="M76 48 C60 36 44 44 44 66 C44 82 52 92 60 86 C66 78 68 64 80 56 Z" fill={C.orelha} {...traco} />
            </g>
            <g className="orelha-d p">
              <path d="M124 48 C140 36 156 44 156 66 C156 82 148 92 140 86 C134 78 132 64 120 56 Z" fill={C.orelha} {...traco} />
            </g>
            {/* sobrancelhas */}
            <path d="M78 55 Q86 50 93 54 M107 54 Q114 50 122 55" fill="none" stroke={C.tinta} strokeWidth="2.4" strokeLinecap="round" />
            {/* olhos: brancos aparecem só quando assustado */}
            <g className="olhos-brancos p">
              <circle cx="86" cy="68" r="8.6" fill="#fff" {...traco} strokeWidth={2} />
              <circle cx="114" cy="68" r="8.6" fill="#fff" {...traco} strokeWidth={2} />
            </g>
            <g className="olhos p">
              <circle cx="86" cy="68" r="6.2" fill="#1d151b" />
              <circle cx="114" cy="68" r="6.2" fill="#1d151b" />
              <circle cx="88" cy="65.6" r="2" fill="#fff" />
              <circle cx="116" cy="65.6" r="2" fill="#fff" />
            </g>
            <g className="olhos-felizes p" fill="none" stroke={C.tinta} strokeWidth="3" strokeLinecap="round">
              <path d="M79 69 Q86 61 93 69" />
              <path d="M107 69 Q114 61 121 69" />
            </g>
            {/* focinho */}
            <ellipse cx="100" cy="92" rx="21" ry="16" fill={C.creme} {...traco} strokeWidth={2.6} />
            <g className="nariz p">
              <ellipse cx="100" cy="84" rx="8.5" ry="6.2" fill={C.tinta} />
              <ellipse cx="97.5" cy="82" rx="2.6" ry="1.4" fill="#fff" opacity="0.7" />
            </g>
            <path d="M100 90 V95 M91 96 Q95.5 101 100 95 Q104.5 101 109 96" fill="none" stroke={C.tinta} strokeWidth="2.4" strokeLinecap="round" />
            <path className="lingua p" d="M95 99 Q100 116 105 99 Z" fill={C.lingua} stroke={C.tinta} strokeWidth="2" strokeLinejoin="round" />
            <ellipse className="boca-aberta p" cx="100" cy="100" rx="6" ry="5" fill="#5a1f2a" stroke={C.tinta} strokeWidth="2" style={{ transformOrigin: "100px 96px" }} />
          </g>
        </g>
      </g>

      <g className="zzz p" fill={C.coleira} fontFamily="Montserrat, Inter, sans-serif" fontWeight="800">
        <text x="140" y="44" fontSize="14">z</text>
        <text x="150" y="30" fontSize="17">z</text>
        <text x="162" y="14" fontSize="20">Z</text>
      </g>
    </svg>
  );
}

// --------------------------------------------------------------------------------------------
// Reações a partir do que a pessoa escreve. Transitórias (alguns segundos) por cima do humor base.
const AGRADECER = /\b(obrigad[oa]s?|brigad[oa]|valeu|vlw|agrade[cç]o|grat[oa]|thanks|thank you|bom garoto|muito bem|perfeito|show de bola|top demais)\b/i;
const CHAMAR = /\b(caramelo|ei|psiu|ô|oi)\b|^(caramelo|ei|psiu)[!?.,]?/i;
const BRINCAR = /\b(brinc\w*|bora jogar|vamos jogar|pega a bolinha|bolinha)\b/i;

export function humorDoTexto(texto: string): Humor | null {
  if (AGRADECER.test(texto)) return "feliz";
  if (BRINCAR.test(texto)) return "brincando";
  if (CHAMAR.test(texto)) return "atento";
  return null;
}

/** Controla o humor: base (pensando/calmo/dormindo) + reações curtas (feliz, atento, assustado...). */
export function useCaramelo({ pensando = false, dormeApos = 90_000 }: { pensando?: boolean; dormeApos?: number } = {}) {
  const [reacao, setReacao] = React.useState<Humor | null>(null);
  const [dormindo, setDormindo] = React.useState(false);
  const timer = React.useRef<number>(undefined);
  const ultimoUso = React.useRef(Date.now());

  const reagir = React.useCallback((h: Humor, ms = 3600) => {
    ultimoUso.current = Date.now();
    setDormindo(false);
    window.clearTimeout(timer.current);
    setReacao(h);
    timer.current = window.setTimeout(() => setReacao(null), ms);
  }, []);

  /** Chame com a mensagem da pessoa: decide se o Caramelo reage. */
  const ouvir = React.useCallback((texto: string) => {
    const h = humorDoTexto(texto);
    ultimoUso.current = Date.now();
    if (dormindo) reagir(h ?? "atento", 2400);
    else if (h) reagir(h, h === "feliz" ? 4200 : 3000);
    setDormindo(false);
  }, [dormindo, reagir]);

  // cochila depois de um tempo sem uso; boceja de vez em quando antes disso
  React.useEffect(() => {
    const id = window.setInterval(() => {
      const parado = Date.now() - ultimoUso.current;
      if (parado > dormeApos) setDormindo(true);
      else if (parado > 25_000 && Math.random() < 0.18) reagir("bocejando", 1800);
    }, 8000);
    return () => window.clearInterval(id);
  }, [dormeApos, reagir]);

  React.useEffect(() => () => window.clearTimeout(timer.current), []);

  const humor: Humor = reacao ?? (pensando ? "pensando" : dormindo ? "dormindo" : "calmo");
  return { humor, reagir, ouvir, carinho: () => reagir("feliz", 2600) };
}

export const FALA: Partial<Record<Humor, string>> = {
  feliz: "De nada! Tô abanando o rabo aqui.",
  atento: "Oi! Tô ouvindo.",
  pensando: "Farejando a resposta…",
  assustado: "Ops… algo deu errado.",
  brincando: "Bora! Mas primeiro me passa uma tarefa.",
  dormindo: "Zzz… escreva algo para me acordar.",
};
