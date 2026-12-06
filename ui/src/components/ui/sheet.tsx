import * as React from "react";
import * as D from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

export const Sheet = D.Root;

export function SheetContent({
  titulo, descricao, children, className, ...p
}: React.ComponentProps<typeof D.Content> & { titulo: string; descricao?: string }) {
  return (
    <D.Portal>
      <D.Overlay className="sheet-fundo fixed inset-0 z-40 bg-tinta/40" />
      <D.Content
        className={cn(
          "sheet-conteudo fixed inset-y-0 right-0 z-50 flex w-full max-w-2xl flex-col border-l bg-superficie shadow-2xl",
          className,
        )}
        {...(descricao ? {} : { "aria-describedby": undefined })}
        {...p}
      >
        <div className="flex items-start justify-between gap-4 border-b px-5 py-4">
          <div>
            <D.Title className="font-semibold">{titulo}</D.Title>
            {descricao ? <D.Description className="mt-0.5 text-sm text-texto-suave">{descricao}</D.Description> : null}
          </div>
          <D.Close className="grid size-9 place-items-center rounded-lg text-texto-suave hover:bg-superficie-2" aria-label="Fechar">
            <X className="size-5" />
          </D.Close>
        </div>
        {children}
      </D.Content>
    </D.Portal>
  );
}
