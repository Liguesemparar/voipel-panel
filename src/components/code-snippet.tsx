import { CopyButton } from "@/components/copy-button";

/** Bloco de código com título e, opcionalmente, botão de copiar. */
export function CodeSnippet({ title, text, copy }: { title: string; text: string; copy?: boolean }) {
  return (
    <div className="grid gap-2">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-medium">{title}</h3>
        {copy && <CopyButton value={text} />}
      </div>
      <pre className="overflow-x-auto rounded-lg bg-muted p-3 font-mono text-xs leading-relaxed">{text}</pre>
    </div>
  );
}
