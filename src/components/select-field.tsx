"use client";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";

export type SelectOption = { value: string; label: string };

/**
 * Select do shadcn que participa de <form> (envia `name`/valor), com rótulos nas opções.
 * Use no lugar do <select> nativo.
 */
export function SelectField({
  id,
  name,
  options,
  defaultValue,
  placeholder = "Selecione…",
  className,
  required,
  disabled,
}: {
  id?: string;
  name: string;
  options: SelectOption[];
  defaultValue?: string;
  placeholder?: string;
  className?: string;
  required?: boolean;
  disabled?: boolean;
}) {
  return (
    <Select name={name} items={options} defaultValue={defaultValue} required={required} disabled={disabled}>
      <SelectTrigger id={id} className={cn("w-full data-[size=default]:h-9", className)}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false}>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
