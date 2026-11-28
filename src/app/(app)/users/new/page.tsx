import { PageHeader } from "@/components/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { requireAdmin } from "@/lib/auth-server";
import { createUserAction } from "../actions";
import { UserForm } from "../user-form";

export default async function NewUserPage() {
  await requireAdmin();
  return (
    <>
      <PageHeader title="Novo usuário" description="A pessoa entra com o e-mail e a senha inicial definidos aqui." />
      <Card className="max-w-2xl">
        <CardContent>
          <UserForm action={createUserAction} withPassword submitLabel="Criar usuário" />
        </CardContent>
      </Card>
    </>
  );
}
