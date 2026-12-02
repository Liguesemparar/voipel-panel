import { KeyRound } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { ApiTokenRow } from "@/features/api-tokens/service";
import { formatSaoPaulo } from "@/lib/time";
import { RevokeApiTokenDialog } from "./api-token-dialogs";

const dateTime = (d: Date) => formatSaoPaulo(d).slice(0, 16);

/** Tokens da API externa. Nunca mostra o token (só o prefixo): o texto completo só existe na criação. */
export function ApiTokensList({ tokens }: { tokens: ApiTokenRow[] }) {
  if (tokens.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 px-6 py-10 text-center">
        <KeyRound className="size-5 text-muted-foreground" aria-hidden />
        <p className="text-sm font-medium">Nenhum token criado.</p>
        <p className="max-w-sm text-sm text-muted-foreground">Crie um token para o servidor PBX consultar a franquia das linhas.</p>
      </div>
    );
  }
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Nome</TableHead>
          <TableHead>Token</TableHead>
          <TableHead>Criado em</TableHead>
          <TableHead>Último uso</TableHead>
          <TableHead>Situação</TableHead>
          <TableHead className="text-right">Ações</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {tokens.map((t) => (
          <TableRow key={t.id}>
            <TableCell className="font-medium">{t.name}</TableCell>
            <TableCell className="font-mono text-xs text-muted-foreground">{t.prefix}…</TableCell>
            <TableCell className="tabular-nums text-muted-foreground">{dateTime(t.createdAt)}</TableCell>
            <TableCell className="tabular-nums text-muted-foreground">{t.lastUsedAt ? dateTime(t.lastUsedAt) : "Nunca usado"}</TableCell>
            <TableCell>
              {t.revokedAt ? (
                <Badge variant="secondary" className="border-0 bg-muted text-muted-foreground">Revogado</Badge>
              ) : (
                <Badge variant="secondary" className="border-0 bg-accent text-accent-foreground">Ativo</Badge>
              )}
            </TableCell>
            <TableCell>
              <div className="flex justify-end">{!t.revokedAt && <RevokeApiTokenDialog token={{ id: t.id, name: t.name }} />}</div>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
