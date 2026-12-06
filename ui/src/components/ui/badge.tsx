import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const selo = cva(
  "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium [&_svg]:size-3.5",
  {
    variants: {
      tom: {
        neutro: "bg-superficie-2 text-texto-suave",
        sucesso: "bg-sucesso/12 text-sucesso",
        aviso: "bg-aviso/12 text-aviso",
        perigo: "bg-perigo/12 text-perigo",
        marca: "bg-creme text-texto",
      },
    },
    defaultVariants: { tom: "neutro" },
  },
);

export function Badge({ className, tom, ...p }: React.HTMLAttributes<HTMLSpanElement> & VariantProps<typeof selo>) {
  return <span className={cn(selo({ tom }), className)} {...p} />;
}
