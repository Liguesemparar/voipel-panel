import Link from "next/link";
import { ChevronRight, Plus, ShieldCheck } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getDb } from "@/db/client";
import { listUsers } from "@/features/users/service";
import { requireAdmin } from "@/lib/auth-server";
import { formatSaoPaulo } from "@/lib/time";
import { cn } from "@/lib/utils";
import { ROLE_LABEL } from "./user-form";

export const dynamic = "force-dynamic";

export default async function UsersPage() {
  const me = await requireAdmin();
  const rows = await listUsers(getDb());
  return (
    <>
      <PageHeader
        title="Usuários"
        description="Quem acessa o painel. Administradores também gerenciam usuários; usuários comuns usam todo o resto."
        actions={
          <Link href="/users/new" className={buttonVariants({ size: "lg" })}>
            <Plus /> Novo usuário
          </Link>
        }
      />
      <Card className="gap-0 py-0">
        <CardContent className="px-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Nome</TableHead>
                <TableHead>E-mail</TableHead>
                <TableHead>Tipo</TableHead>
                <TableHead>Criado em</TableHead>
                <TableHead className="w-10" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((u) => (
                <TableRow key={u.id} className="group relative">
                  <TableCell>
                    <Link href={`/users/${u.id}`} className="font-medium after:absolute after:inset-0 hover:text-primary">
                      {u.name}
                    </Link>
                    {u.id === me.userId && <Badge variant="secondary" className="ml-2">você</Badge>}
                  </TableCell>
                  <TableCell className="text-muted-foreground">{u.email}</TableCell>
                  <TableCell>
                    <Badge variant="secondary" className={cn("border-0", u.role === "admin" ? "bg-accent text-accent-foreground" : "bg-muted text-muted-foreground")}>
                      {u.role === "admin" && <ShieldCheck className="size-3" aria-hidden />}
                      {ROLE_LABEL[u.role]}
                    </Badge>
                  </TableCell>
                  <TableCell className="tabular-nums text-muted-foreground">{formatSaoPaulo(u.createdAt).slice(0, 10)}</TableCell>
                  <TableCell className="text-muted-foreground">
                    <ChevronRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </>
  );
}
