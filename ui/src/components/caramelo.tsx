import imagem from "@/assets/caramelo.webp";
import { cn } from "@/lib/utils";

/** O mascote do SOIA. Aparece onde ajuda: identidade, espera, lista vazia e erro. */
export function Caramelo({ tamanho = 40, className, decorativo = false }: { tamanho?: number; className?: string; decorativo?: boolean }) {
  return (
    <img
      src={imagem}
      width={tamanho}
      height={tamanho}
      alt={decorativo ? "" : "Caramelo, o mascote do SOIA"}
      aria-hidden={decorativo || undefined}
      className={cn("shrink-0 select-none rounded-[22%]", className)}
      draggable={false}
    />
  );
}
