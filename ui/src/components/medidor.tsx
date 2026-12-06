import { cn } from "@/lib/utils";

/** Barra de uso (CPU, memória, disco). Fica âmbar acima de 75% e vermelha acima de 90%.
 *  Anima só transform (scaleX), que roda fora da thread principal. */
export function Medidor({ valor, rotulo }: { valor: number | null; rotulo: string }) {
  const v = Math.max(0, Math.min(100, valor ?? 0));
  const tom = v >= 90 ? "bg-perigo" : v >= 75 ? "bg-aviso" : "bg-marca";
  return (
    <div
      role="meter"
      aria-label={rotulo}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(v)}
      className="mt-3 h-1.5 overflow-hidden rounded-full bg-superficie-2"
    >
      <div
        className={cn("h-full w-full origin-left rounded-full transition-transform duration-500 ease-[var(--ease-out)]", tom)}
        style={{ transform: `scaleX(${v / 100})` }}
      />
    </div>
  );
}
