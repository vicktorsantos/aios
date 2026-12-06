import * as React from "react";
import { RefreshCw } from "lucide-react";
import { Caramelo } from "./caramelo";
import { Button } from "./ui/button";

export function EstadoVazio({ titulo, children, acao }: { titulo: string; children?: React.ReactNode; acao?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-12 text-center">
      <Caramelo tamanho={72} decorativo className="opacity-95" />
      <h3 className="mt-4 font-semibold">{titulo}</h3>
      {children ? <div className="mt-1.5 max-w-md text-sm leading-6 text-texto-suave">{children}</div> : null}
      {acao ? <div className="mt-5">{acao}</div> : null}
    </div>
  );
}

export function EstadoErro({ mensagem, aoTentar }: { mensagem: string; aoTentar?: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-center px-6 py-12 text-center">
      <Caramelo tamanho={72} decorativo className="grayscale-[35%]" />
      <h3 className="mt-4 font-semibold">O Caramelo não conseguiu buscar isso</h3>
      <p className="mt-1.5 max-w-md text-sm leading-6 text-texto-suave">{mensagem}</p>
      {aoTentar ? (
        <Button variante="secundario" className="mt-5" onClick={aoTentar}>
          <RefreshCw /> Tentar de novo
        </Button>
      ) : null}
    </div>
  );
}

export function Comando({ children }: { children: string }) {
  return (
    <code className="whitespace-nowrap rounded-md bg-superficie-2 px-1.5 py-0.5 font-mono text-[13px] text-texto">{children}</code>
  );
}
