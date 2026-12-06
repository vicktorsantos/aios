import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Valores em dólar: centavos de centavo aparecem, porque a IA local e o cache custam frações. */
export function dolar(v: number | null | undefined) {
  const n = v ?? 0;
  if (n === 0) return "US$ 0,00";
  const casas = Math.abs(n) < 0.01 ? 4 : 2;
  return "US$ " + n.toLocaleString("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas });
}

export function numero(v: number | null | undefined) {
  return (v ?? 0).toLocaleString("pt-BR");
}

export function tokens(v: number | null | undefined) {
  const n = v ?? 0;
  if (n >= 1_000_000) return (n / 1_000_000).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + " mi";
  if (n >= 10_000) return Math.round(n / 1000).toLocaleString("pt-BR") + " mil";
  return n.toLocaleString("pt-BR");
}

export function pct(parte: number, total: number) {
  return total > 0 ? Math.round((100 * parte) / total) : 0;
}

export function diaCurto(iso: string) {
  const [, m, d] = iso.split("-");
  return `${d}/${m}`;
}

/** Número decimal no formato brasileiro (vírgula). */
export function dec(v: number | null | undefined, casas = 1) {
  return (v ?? 0).toLocaleString("pt-BR", { maximumFractionDigits: casas });
}
