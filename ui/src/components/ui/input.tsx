import * as React from "react";
import { cn } from "@/lib/utils";

const base =
  "w-full rounded-[10px] border bg-superficie px-3 text-[15px] text-texto placeholder:text-texto-suave/80 " +
  "transition-[border-color] duration-150 focus-visible:border-marca focus-visible:outline-none " +
  "focus-visible:ring-2 focus-visible:ring-marca/25 disabled:opacity-60";

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...p }, ref) => <input ref={ref} className={cn(base, "h-11", className)} {...p} />,
);
Input.displayName = "Input";

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(
  ({ className, ...p }, ref) => <textarea ref={ref} className={cn(base, "resize-none py-2.5 leading-6", className)} {...p} />,
);
Textarea.displayName = "Textarea";

export function Label({ className, ...p }: React.LabelHTMLAttributes<HTMLLabelElement>) {
  return <label className={cn("mb-1.5 block text-sm font-medium", className)} {...p} />;
}
