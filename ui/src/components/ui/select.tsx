import * as React from "react";
import * as S from "@radix-ui/react-select";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

export const Select = S.Root;
export const SelectValue = S.Value;
export const SelectGroup = S.Group;

export function SelectTrigger({ className, children, ...p }: React.ComponentProps<typeof S.Trigger>) {
  return (
    <S.Trigger
      className={cn(
        "flex h-10 min-w-0 items-center justify-between gap-2 rounded-[10px] border bg-superficie px-3 text-sm " +
          "data-[placeholder]:text-texto-suave focus-visible:border-marca [&>span]:truncate",
        className,
      )}
      {...p}
    >
      {children}
      <S.Icon asChild>
        <ChevronDown className="size-4 shrink-0 text-texto-suave" />
      </S.Icon>
    </S.Trigger>
  );
}

export function SelectContent({ className, children, ...p }: React.ComponentProps<typeof S.Content>) {
  return (
    <S.Portal>
      <S.Content
        position="popper"
        sideOffset={6}
        className={cn(
          "select-conteudo z-50 max-h-[min(var(--radix-select-content-available-height),420px)] min-w-[var(--radix-select-trigger-width)] " +
            "overflow-hidden rounded-xl border bg-superficie shadow-xl",
          className,
        )}
        {...p}
      >
        <S.Viewport className="p-1">{children}</S.Viewport>
      </S.Content>
    </S.Portal>
  );
}

export function SelectLabel({ className, ...p }: React.ComponentProps<typeof S.Label>) {
  return <S.Label className={cn("px-2.5 pb-1 pt-2.5 text-xs font-semibold uppercase tracking-wide text-texto-suave", className)} {...p} />;
}

export function SelectItem({ className, children, ...p }: React.ComponentProps<typeof S.Item>) {
  return (
    <S.Item
      className={cn(
        "relative flex cursor-default select-none items-center rounded-lg py-2 pl-8 pr-3 text-sm outline-none " +
          "data-[highlighted]:bg-superficie-2 data-[disabled]:opacity-50",
        className,
      )}
      {...p}
    >
      <S.ItemIndicator className="absolute left-2.5">
        <Check className="size-4 text-marca" />
      </S.ItemIndicator>
      <S.ItemText>{children}</S.ItemText>
    </S.Item>
  );
}
