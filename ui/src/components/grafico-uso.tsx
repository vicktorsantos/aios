import * as React from "react";
import type { Dia } from "@/lib/api";
import { diaCurto, dolar, numero } from "@/lib/utils";

/** Barras empilhadas por dia: gasto (caramelo) + economizado (azul) = o que custaria sem o SOIA.
 *  Especificação da skill de dataviz: marcas finas, ponta arredondada de 4px ancorada na base,
 *  2px de respiro entre segmentos, grade recessiva, tooltip por barra, área de toque maior que a barra. */
export function GraficoUso({ dias }: { dias: Dia[] }) {
  const ref = React.useRef<HTMLDivElement>(null);
  const [largura, setLargura] = React.useState(640);
  const [foco, setFoco] = React.useState<number | null>(null);

  React.useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setLargura(Math.max(280, e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const altura = 220, esq = 56, dir = 8, topo = 12, base = 28;
  const areaL = largura - esq - dir, areaA = altura - topo - base;
  const max = Math.max(...dias.map((d) => d.custo + d.economia), 0);
  const escalaMax = max > 0 ? niceMax(max) : 1;
  const y = (v: number) => topo + areaA - (v / escalaMax) * areaA;
  const passo = areaL / dias.length;
  const larguraBarra = Math.min(28, Math.max(6, passo * 0.56));
  const marcas = [0, 0.5, 1].map((f) => f * escalaMax);
  const rotuloA = dias.length > 10 && largura < 520 ? 2 : 1;
  const d = foco !== null ? dias[foco] : null;

  return (
    <div ref={ref} className="relative">
      <svg width={largura} height={altura} role="img" aria-label="Gasto e economia por dia" className="block overflow-visible">
        {marcas.map((m) => (
          <g key={m}>
            <line x1={esq} x2={largura - dir} y1={y(m)} y2={y(m)} className="stroke-borda" strokeDasharray={m === 0 ? undefined : "2 4"} />
            <text x={esq - 8} y={y(m)} dy="0.32em" textAnchor="end" className="fill-texto-suave text-[11px] tabular-nums">
              {m === 0 ? "0" : dolar(m)}
            </text>
          </g>
        ))}
        {dias.map((dia, i) => {
          const cx = esq + passo * i + passo / 2;
          const x = cx - larguraBarra / 2;
          const yGasto = y(dia.custo), yTotal = y(dia.custo + dia.economia);
          const temGasto = dia.custo > 0, temEcon = dia.economia > 0;
          const ativo = foco === i;
          return (
            <g key={dia.dia} opacity={foco === null || ativo ? 1 : 0.45} className="transition-opacity duration-150">
              {temGasto && (
                <path d={barra(x, yGasto, larguraBarra, y(0) - yGasto, !temEcon)} fill="var(--serie-gasto)" />
              )}
              {temEcon && (
                <path
                  d={barra(x, yTotal, larguraBarra, Math.max(0, yGasto - yTotal - (temGasto ? 2 : 0)), true)}
                  fill="var(--serie-economia)"
                />
              )}
              {i % rotuloA === 0 && (
                <text x={cx} y={altura - 8} textAnchor="middle" className="fill-texto-suave text-[11px] tabular-nums">
                  {diaCurto(dia.dia)}
                </text>
              )}
              {/* área de interação: a coluna inteira */}
              <rect
                x={esq + passo * i}
                y={topo}
                width={passo}
                height={areaA}
                fill="transparent"
                tabIndex={0}
                role="button"
                aria-label={`${diaCurto(dia.dia)}: gasto ${dolar(dia.custo)}, economizado ${dolar(dia.economia)}`}
                onMouseEnter={() => setFoco(i)}
                onMouseLeave={() => setFoco(null)}
                onFocus={() => setFoco(i)}
                onBlur={() => setFoco(null)}
                className="cursor-default outline-none"
              />
            </g>
          );
        })}
      </svg>
      {d && foco !== null && (
        <div
          role="tooltip"
          className="pointer-events-none absolute z-10 w-52 rounded-lg border bg-superficie p-3 text-xs shadow-lg"
          style={{
            // ao lado da barra (nunca por cima dela); vira para a esquerda perto da borda
            left: esq + passo * (foco + 1) + 216 > largura ? esq + passo * foco - 216 : esq + passo * (foco + 1) + 8,
            top: 8,
          }}
        >
          <p className="mb-2 font-semibold">{diaCurto(d.dia)}</p>
          <Linha cor="var(--serie-gasto)" rotulo="Gasto" valor={dolar(d.custo)} />
          <Linha cor="var(--serie-economia)" rotulo="Economizado" valor={dolar(d.economia)} />
          <div className="mt-2 border-t pt-2 text-texto-suave">
            Sem o SOIA: <span className="font-medium text-texto">{dolar(d.custo + d.economia)}</span>
            <br />
            {numero(d.chamadas)} chamadas · {numero(d.local + d.cache)} sem custo
          </div>
        </div>
      )}
    </div>
  );
}

function Linha({ cor, rotulo, valor }: { cor: string; rotulo: string; valor: string }) {
  return (
    <div className="flex items-center justify-between gap-3 py-0.5">
      <span className="flex items-center gap-2 text-texto-suave">
        <span className="size-2.5 rounded-[3px]" style={{ background: cor }} />
        {rotulo}
      </span>
      <span className="font-medium tabular-nums">{valor}</span>
    </div>
  );
}

export function LegendaUso() {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-texto-suave">
      <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-[3px] bg-[var(--serie-gasto)]" />Gasto</span>
      <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-[3px] bg-[var(--serie-economia)]" />Economizado pelo SOIA</span>
    </div>
  );
}

/** Retângulo com cantos superiores arredondados (4px) só na ponta de dados. */
function barra(x: number, y: number, w: number, h: number, pontaArredondada: boolean) {
  if (h <= 0) return "";
  const r = pontaArredondada ? Math.min(4, h, w / 2) : 0;
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

function niceMax(v: number) {
  const exp = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / exp;
  const nice = n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10;
  return nice * exp;
}
