import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, FileText, MapPin, RefreshCw, Search, Unlink } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getDb } from "@/db/client";
import { getClientWithLocations, listUnlinkedPoCustomers } from "@/features/clients/service";
import { requireUser } from "@/lib/auth-server";
import { ClientForm } from "../../client-form";
import { addLocationAction, refreshPoCustomersAction, removeLocationAction, updateClientAction } from "../../actions";

export const dynamic = "force-dynamic";

const ERRORS: Record<string, string> = {
  LOCATION_ALREADY_LINKED: "Esse customer do PortaOne já está vinculado a outro local.",
  PO_CUSTOMER_NOT_FOUND: "Customer não encontrado. Atualize a lista do PortaOne e tente de novo.",
};

/** "Pos - REDE MODELO - 01 - Riviera" → "Riviera" (sugestão de nome do local). */
const suggestName = (poName: string) => poName.split(" - ").at(-1) ?? poName;

export default async function ClientPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ q?: string; erro?: string }>;
}) {
  await requireUser();
  const { id } = await params;
  const { q, erro } = await searchParams;
  const db = getDb();
  const client = await getClientWithLocations(db, id);
  if (!client) notFound();
  const unlinked = (await listUnlinkedPoCustomers(db, q)).slice(0, 30);

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Editar ${client.name}`}
        description="Dados do cliente, locais de acesso e vínculo com os customers do PortaOne."
        actions={
          <>
            <Link href={`/clients/${client.id}`} className={buttonVariants({ variant: "outline", size: "lg" })}>
              <ArrowLeft /> Ver XDRs
            </Link>
            <Link href={`/reports?client=${client.id}`} className={buttonVariants({ size: "lg" })}>
              <FileText /> Gerar relatório
            </Link>
          </>
        }
      />

      <Card>
        <CardHeader>
          <CardTitle>Dados do cliente</CardTitle>
        </CardHeader>
        <CardContent>
          <ClientForm action={updateClientAction.bind(null, id)} defaults={client} submitLabel="Salvar alterações" showActive />
        </CardContent>
      </Card>

      <Card className="gap-0 py-0">
        <CardHeader className="border-b py-4">
          <CardTitle>Locais de acesso <Badge variant="secondary" className="ml-1.5 tabular-nums">{client.locations.length}</Badge></CardTitle>
          <CardDescription>Todos os locais entram juntos no mesmo extrato.</CardDescription>
        </CardHeader>
        <CardContent className="px-0">
          {client.locations.length === 0 ? (
            <EmptyState icon={MapPin} title="Nenhum local vinculado" description="Vincule um customer do PortaOne na seção abaixo." />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Local</TableHead>
                  <TableHead>Customer no PortaOne</TableHead>
                  <TableHead className="w-32" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {client.locations.map((l) => (
                  <TableRow key={l.id}>
                    <TableCell className="font-medium">{l.name}</TableCell>
                    <TableCell className="text-muted-foreground">
                      {l.poName} <span className="tabular-nums">#{l.iCustomer}</span>
                    </TableCell>
                    <TableCell className="text-right">
                      <form action={removeLocationAction.bind(null, id, l.id)}>
                        <Button type="submit" variant="ghost" size="sm" className="text-muted-foreground hover:text-destructive">
                          <Unlink /> Desvincular
                        </Button>
                      </form>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Vincular customer do PortaOne</CardTitle>
          <CardDescription>Só aparecem customers que ainda não pertencem a nenhum local.</CardDescription>
          <div className="col-start-2 row-span-2 row-start-1 self-start justify-self-end">
            <form action={refreshPoCustomersAction.bind(null, id)}>
              <Button type="submit" variant="outline" size="sm">
                <RefreshCw /> Atualizar lista do PortaOne
              </Button>
            </form>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {erro && (
            <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {ERRORS[erro] ?? "Erro ao vincular."}
            </p>
          )}
          <form className="flex max-w-md gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input name="q" defaultValue={q} placeholder="Buscar pelo nome (ex.: Riviera)" className="h-9 pl-8" />
            </div>
            <Button type="submit" variant="secondary" size="lg" className="h-9">Buscar</Button>
          </form>
          {unlinked.length === 0 ? (
            <p className="rounded-lg border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">
              Nenhum customer livre encontrado. Use “Atualizar lista do PortaOne”.
            </p>
          ) : (
            <ul className="max-h-96 divide-y overflow-y-auto rounded-lg border">
              {unlinked.map((c) => (
                <li key={c.iCustomer} className="flex flex-wrap items-center gap-3 bg-card px-3 py-2 hover:bg-muted/40">
                  <span className="min-w-0 flex-1 truncate text-sm">
                    {c.name} <span className="tabular-nums text-muted-foreground">#{c.iCustomer}</span>
                  </span>
                  <form action={addLocationAction.bind(null, id)} className="flex gap-2">
                    <input type="hidden" name="iCustomer" value={c.iCustomer} />
                    <Input name="name" defaultValue={suggestName(c.name)} className="h-8 w-48" aria-label="Nome do local" />
                    <Button type="submit" size="sm">Vincular</Button>
                  </form>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
