"use client";

import { cloneElement, createContext, useContext, useState, type ReactElement } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

const Ctx = createContext<{ close: () => void } | null>(null);

/** Dentro de um FormDialog, devolve `close()` para fechar o modal (ex.: após salvar). */
export function useFormDialog() {
  return useContext(Ctx);
}

/**
 * Modal para formulários de CRUD. `trigger` é o botão que abre (recebe o onClick).
 * O conteúdo é desmontado ao fechar, então o formulário volta limpo na próxima abertura.
 */
export function FormDialog({
  trigger,
  title,
  description,
  children,
  className,
}: {
  trigger: ReactElement<{ onClick?: () => void }>;
  title: string;
  description?: string;
  children: React.ReactNode;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      {cloneElement(trigger, { onClick: () => setOpen(true) })}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className={cn("sm:max-w-md", className)}>
          <DialogHeader>
            <DialogTitle className="text-base">{title}</DialogTitle>
            {description && <DialogDescription>{description}</DialogDescription>}
          </DialogHeader>
          <Ctx.Provider value={{ close: () => setOpen(false) }}>{children}</Ctx.Provider>
        </DialogContent>
      </Dialog>
    </>
  );
}
