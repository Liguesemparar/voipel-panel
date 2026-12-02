import { ExternalLink, Info } from "lucide-react";
import Link from "next/link";
import { CodeSnippet } from "@/components/code-snippet";
import { InlineCodeText } from "@/components/inline-code-text";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { FRANCHISE_DECISION_NOTE } from "@/features/franchise/api-doc";
import { API_FIELDS, API_RESPONSE_CODES } from "@/features/franchise/api-example";
import { cn } from "@/lib/utils";

const Code = ({ children }: { children: React.ReactNode }) => <code className="font-mono text-xs">{children}</code>;

/** "Como usar" da API externa: exemplo de chamada, exemplo de resposta e referência dos campos. */
export function ApiUsageCard({ example, sampleAccounts }: { example: { curl: string; response: string }; sampleAccounts: boolean }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Como usar</CardTitle>
        <CardDescription>
          A rota devolve a franquia de minutos de cada linha do portal DC, lida direto do PortaOne. Se o portal não responder, vem a última leitura salva e <Code>external</Code> fica <Code>false</Code>.
        </CardDescription>
        <CardAction>
          <Link href="/docs" target="_blank" rel="noopener noreferrer" className={cn(buttonVariants({ variant: "outline", size: "sm" }))}>
            Documentação completa <ExternalLink />
          </Link>
        </CardAction>
      </CardHeader>
      <CardContent className="grid gap-5">
        {sampleAccounts && (
          <Alert>
            <Info />
            <AlertTitle>O portal DC não está configurado neste ambiente</AlertTitle>
            <AlertDescription>O exemplo usa linhas fictícias. Com as variáveis <Code>PORTAONE_DC_*</Code> definidas, ele passa a mostrar o nome das suas linhas.</AlertDescription>
          </Alert>
        )}

        <CodeSnippet title="Exemplo de chamada" text={example.curl} copy />
        <p className="-mt-3 text-xs text-muted-foreground">Troque <Code>SEU_TOKEN</Code> pelo token criado acima.</p>
        <CodeSnippet title="Exemplo de resposta (valores ilustrativos)" text={example.response} />

        <Alert>
          <Info />
          <AlertTitle>{FRANCHISE_DECISION_NOTE.title}</AlertTitle>
          <AlertDescription>
            <InlineCodeText text={FRANCHISE_DECISION_NOTE.body} />
          </AlertDescription>
        </Alert>

        <div className="grid gap-2">
          <h3 className="text-sm font-medium">Campos da resposta</h3>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Campo</TableHead>
                <TableHead>Onde</TableHead>
                <TableHead>O que significa</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {API_FIELDS.map((f) => (
                <TableRow key={`${f.scope}-${f.name}`}>
                  <TableCell className="align-top"><Code>{f.name}</Code></TableCell>
                  <TableCell className="align-top text-muted-foreground">{f.scope === "resposta" ? "Resposta" : "Cada linha"}</TableCell>
                  <TableCell className="whitespace-normal text-muted-foreground">{f.description}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>

        <div className="grid gap-2">
          <h3 className="text-sm font-medium">Códigos de resposta</h3>
          <Table>
            <TableBody>
              {API_RESPONSE_CODES.map((c) => (
                <TableRow key={c.code}>
                  <TableCell className="w-16 align-top"><Code>{c.code}</Code></TableCell>
                  <TableCell className="whitespace-normal text-muted-foreground">{c.description}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </CardContent>
    </Card>
  );
}
