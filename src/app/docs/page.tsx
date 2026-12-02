import type { Metadata } from "next";
import { CodeSnippet } from "@/components/code-snippet";
import { InlineCodeText } from "@/components/inline-code-text";
import { Badge } from "@/components/ui/badge";
import { API_ENDPOINTS, GENERAL_SECTIONS } from "@/features/api-docs/registry";
import { apiBaseUrl } from "@/features/franchise/api-example";
import { EndpointSection } from "./endpoint-section";

// Página pública (sem login): só instruções e exemplos fictícios; nenhum token nem dado do ambiente.
export const metadata: Metadata = {
  title: "Documentação da API",
  description: "Como usar a API externa do painel Voipel.",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default function DocsPage() {
  const baseUrl = apiBaseUrl();
  return (
    <div className="grid gap-10 lg:grid-cols-[15rem_minmax(0,1fr)]">
      <nav aria-label="Índice" className="lg:sticky lg:top-6 lg:self-start">
        <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">Geral</p>
        <ul className="grid gap-1 text-sm">
          {GENERAL_SECTIONS.map((s) => (
            <li key={s.id}>
              <a href={`#${s.id}`} className="text-muted-foreground transition-colors hover:text-foreground">{s.title}</a>
            </li>
          ))}
        </ul>
        <p className="mb-2 mt-5 text-xs font-medium uppercase tracking-wide text-muted-foreground">Métodos</p>
        <ul className="grid gap-1.5 text-sm">
          {API_ENDPOINTS.map((e) => (
            <li key={e.id}>
              <a href={`#${e.id}`} className="flex items-center gap-2 text-muted-foreground transition-colors hover:text-foreground">
                <Badge variant="secondary" className="px-1.5 font-mono text-[0.65rem]">{e.method}</Badge>
                <span className="truncate">{e.title}</span>
              </a>
            </li>
          ))}
        </ul>
      </nav>

      <div className="grid min-w-0 gap-12">
        <header className="grid gap-2">
          <h1 className="text-2xl font-semibold">Documentação da API</h1>
          <p className="text-sm text-muted-foreground">
            Como consultar o painel por outro sistema. URL base: <code className="font-mono text-xs">{baseUrl}</code>
          </p>
        </header>

        {GENERAL_SECTIONS.map((s) => (
          <section key={s.id} id={s.id} className="scroll-mt-6 grid gap-3">
            <h2 className="text-xl font-semibold">{s.title}</h2>
            {s.paragraphs.map((p, i) => (
              <p key={i} className="text-sm text-muted-foreground">
                <InlineCodeText text={p} />
              </p>
            ))}
            {s.code && <CodeSnippet title="Exemplo" text={s.code} />}
          </section>
        ))}

        {API_ENDPOINTS.map((e) => (
          <EndpointSection key={e.id} endpoint={e} baseUrl={baseUrl} />
        ))}
      </div>
    </div>
  );
}
