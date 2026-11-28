import { ShieldCheck } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getDb } from "@/db/client";
import { ROLE_LABEL } from "@/features/auth/roles";
import { listUsers } from "@/features/users/service";
import { requireAdmin } from "@/lib/auth-server";
import { formatSaoPaulo } from "@/lib/time";
import { cn } from "@/lib/utils";
import { CreateUserDialog, DeleteUserDialog, EditUserDialog, ResetPasswordDialog } from "./user-dialogs";

export const dynamic = "force-dynamic";

export default async function UsersPage() {
  const me = await requireAdmin();
  const rows = await listUsers(getDb());
  return (
    <>
      <PageHeader
        title="Usuários"
        description="Quem acessa o painel. Administradores também gerenciam usuários; usuários comuns usam todo o resto."
        actions={<CreateUserDialog />}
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
                <TableHead className="text-right">Ações</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((u) => (
                <TableRow key={u.id}>
                  <TableCell className="font-medium">
                    {u.name}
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
                  <TableCell>
                    <div className="flex justify-end gap-0.5">
                      <EditUserDialog user={u} />
                      <ResetPasswordDialog user={u} />
                      <DeleteUserDialog user={u} isSelf={u.id === me.userId} />
                    </div>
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
