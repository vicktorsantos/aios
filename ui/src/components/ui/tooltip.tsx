import * as React from "react";
import * as T from "@radix-ui/react-tooltip";

export const TooltipProvider = ({ children }: { children: React.ReactNode }) => (
  // depois do primeiro tooltip, os vizinhos abrem na hora (skipDelay)
  <T.Provider delayDuration={400} skipDelayDuration={300}>{children}</T.Provider>
);

export function Dica({ texto, children }: { texto: React.ReactNode; children: React.ReactElement }) {
  return (
    <T.Root>
      <T.Trigger asChild>{children}</T.Trigger>
      <T.Portal>
        <T.Content
          sideOffset={6}
          className="z-50 max-w-64 rounded-lg bg-tinta px-3 py-2 text-xs leading-5 text-white shadow-lg dark:bg-[#24344d]"
        >
          {texto}
        </T.Content>
      </T.Portal>
    </T.Root>
  );
}
