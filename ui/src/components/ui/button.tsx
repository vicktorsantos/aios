import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const botao = cva(
  // pressão: scale .97 em 160ms (feedback imediato); só transform/cores animam
  "inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-[10px] text-sm font-medium " +
    "transition-[transform,background-color,color,border-color] duration-150 ease-[var(--ease-out)] active:scale-[0.97] " +
    "disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variante: {
        principal: "bg-acao text-acao-texto hover:bg-acao-hover",
        secundario: "border bg-superficie text-texto hover:bg-superficie-2",
        fantasma: "text-texto-suave hover:bg-superficie-2 hover:text-texto",
        perigo: "border border-perigo/30 bg-superficie text-perigo hover:bg-perigo/10",
      },
      tamanho: {
        padrao: "h-10 px-4",
        pequeno: "h-8 px-3 text-[13px]",
        icone: "size-10",
        iconePequeno: "size-8",
      },
    },
    defaultVariants: { variante: "principal", tamanho: "padrao" },
  },
);

export type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof botao>;

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variante, tamanho, type = "button", ...props }, ref) => (
    <button ref={ref} type={type} className={cn(botao({ variante, tamanho }), className)} {...props} />
  ),
);
Button.displayName = "Button";
