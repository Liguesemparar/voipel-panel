import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getDb } from "@/db/client";
import { getUser } from "@/features/users/service";
import { requireAdmin } from "@/lib/auth-server";
import { resetPasswordAction, updateUserAction } from "../actions";
import { DeleteUserButton } from "../delete-user-button";
import { PasswordForm, UserForm } from "../user-form";

export const dynamic = "force-dynamic";

export default async function EditUserPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireAdmin();
  const { id } = await params;
  const u = await getUser(getDb(), id);
  if (!u) notFound();
  return (
    <div className="space-y-6">
      <PageHeader
        title={u.name}
        description={u.email}
        actions={
          <Link href="/users" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
            <ArrowLeft className="size-4" /> Voltar para usuários
          </Link>
        }
      />
      <Card className="max-w-2xl">
        <CardHeader><CardTitle>Dados e tipo de acesso</CardTitle></CardHeader>
        <CardContent>
          <UserForm action={updateUserAction.bind(null, id)} defaults={u} submitLabel="Salvar alterações" />
        </CardContent>
      </Card>
      <Card className="max-w-2xl">
        <CardHeader>
          <CardTitle>Redefinir senha</CardTitle>
          <CardDescription>As sessões abertas desse usuário são encerradas.</CardDescription>
        </CardHeader>
        <CardContent><PasswordForm action={resetPasswordAction.bind(null, id)} /></CardContent>
      </Card>
      {u.id !== me.userId && (
        <Card className="max-w-2xl">
          <CardHeader>
            <CardTitle>Excluir usuário</CardTitle>
            <CardDescription>Remove o acesso imediatamente.</CardDescription>
          </CardHeader>
          <CardContent><DeleteUserButton id={u.id} name={u.name} /></CardContent>
        </Card>
      )}
    </div>
  );
}
