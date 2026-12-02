import { Info } from "lucide-react";
import { CodeSnippet } from "@/components/code-snippet";
import { InlineCodeText } from "@/components/inline-code-text";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { ApiEndpointDoc } from "@/features/api-docs/types";

const Code = ({ children }: { children: React.ReactNode }) => <code className="font-mono text-xs">{children}</code>;

/** Uma seção da página `/docs` para um método da API, montada só a partir do registro (`ApiEndpointDoc`). */
export function EndpointSection({ endpoint, baseUrl }: { endpoint: ApiEndpointDoc; baseUrl: string }) {
  const example = endpoint.example(baseUrl);
  return (
    <section id={endpoint.id} className="scroll-mt-6 grid gap-5">
      <div className="grid gap-2">
        <h2 className="text-xl font-semibold">{endpoint.title}</h2>
        <p className="flex flex-wrap items-center gap-2">
          <Badge variant="secondary" className="font-mono">{endpoint.method}</Badge>
          <code className="font-mono text-sm">{endpoint.path}</code>
        </p>
        <p className="text-sm text-muted-foreground">
          <InlineCodeText text={endpoint.summary} />
        </p>
        {endpoint.details?.map((d, i) => (
          <p key={i} className="text-sm text-muted-foreground">
            <InlineCodeText text={d} />
          </p>
        ))}
      </div>

      <div className="grid gap-2">
        <h3 className="text-sm font-medium">Parâmetros</h3>
        {endpoint.params && endpoint.params.length > 0 ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Nome</TableHead>
                <TableHead>Onde</TableHead>
                <TableHead>Obrigatório</TableHead>
                <TableHead>Descrição</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {endpoint.params.map((p) => (
                <TableRow key={`${p.in}-${p.name}`}>
                  <TableCell className="align-top"><Code>{p.name}</Code></TableCell>
                  <TableCell className="align-top text-muted-foreground">{p.in}</TableCell>
                  <TableCell className="align-top text-muted-foreground">{p.required ? "Sim" : "Não"}</TableCell>
                  <TableCell className="whitespace-normal text-muted-foreground"><InlineCodeText text={p.description} /></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : (
          <p className="text-sm text-muted-foreground">Este método não recebe parâmetros.</p>
        )}
      </div>

      <CodeSnippet title="Exemplo de chamada" text={example.request} copy />
      <CodeSnippet title="Exemplo de resposta (valores ilustrativos)" text={example.response} />

      {endpoint.notes?.map((n) => (
        <Alert key={n.title}>
          <Info />
          <AlertTitle>{n.title}</AlertTitle>
          <AlertDescription><InlineCodeText text={n.body} /></AlertDescription>
        </Alert>
      ))}

      {endpoint.response.map((group) => (
        <div key={group.title} className="grid gap-2">
          <h3 className="text-sm font-medium"><InlineCodeText text={group.title} /></h3>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Campo</TableHead>
                <TableHead>O que significa</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {group.fields.map((f) => (
                <TableRow key={f.name}>
                  <TableCell className="align-top"><Code>{f.name}</Code></TableCell>
                  <TableCell className="whitespace-normal text-muted-foreground">{f.description}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ))}

      <div className="grid gap-2">
        <h3 className="text-sm font-medium">Códigos de resposta</h3>
        <Table>
          <TableBody>
            {endpoint.codes.map((c) => (
              <TableRow key={c.code}>
                <TableCell className="w-16 align-top"><Code>{c.code}</Code></TableCell>
                <TableCell className="whitespace-normal text-muted-foreground">{c.description}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </section>
  );
}
