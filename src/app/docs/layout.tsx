import Link from "next/link";
import { Brand } from "@/components/brand";

/** Layout da documentação pública: sem a barra lateral nem a verificação de login do restante do painel. */
export default function DocsLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-background">
      <header className="border-b bg-card">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-3">
          <Brand />
          <div className="flex items-center gap-4 text-sm">
            <span className="hidden text-muted-foreground sm:inline">Documentação da API</span>
            <Link href="/" className="font-medium text-primary underline-offset-4 hover:underline">
              Ir para o painel
            </Link>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-5 py-8 md:py-10">{children}</main>
    </div>
  );
}
