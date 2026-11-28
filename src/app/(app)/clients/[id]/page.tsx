import { requireUser } from "@/lib/auth-server";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getDb } from "@/db/client";
import { getClientWithLocations, listUnlinkedPoCustomers } from "@/features/clients/service";
import { ClientForm } from "../client-form";
import { addLocationAction, refreshPoCustomersAction, removeLocationAction, updateClientAction } from "../actions";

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
    <div className="space-y-8">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">{client.name}</h1>
        <Link href={`/reports?client=${client.id}`} className={buttonVariants({ variant: "outline" })}>Gerar relatório</Link>
      </div>

      <section className="space-y-3">
        <h2 className="font-medium">Dados do cliente</h2>
        <ClientForm action={updateClientAction.bind(null, id)} defaults={client} submitLabel="Salvar" showActive />
      </section>

      <section className="space-y-3">
        <h2 className="font-medium">Locais de acesso ({client.locations.length})</h2>
        {client.locations.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhum local vinculado.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow><TableHead>Local</TableHead><TableHead>Customer no PortaOne</TableHead><TableHead /></TableRow>
            </TableHeader>
            <TableBody>
              {client.locations.map((l) => (
                <TableRow key={l.id}>
                  <TableCell className="font-medium">{l.name}</TableCell>
                  <TableCell className="text-muted-foreground">{l.poName} (#{l.iCustomer})</TableCell>
                  <TableCell>
                    <form action={removeLocationAction.bind(null, id, l.id)}>
                      <Button type="submit" variant="ghost" size="sm">Desvincular</Button>
                    </form>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </section>

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-medium">Vincular customer do PortaOne</h2>
          <form action={refreshPoCustomersAction.bind(null, id)}>
            <Button type="submit" variant="outline" size="sm">Atualizar lista do PortaOne</Button>
          </form>
        </div>
        {erro && <p role="alert" className="text-sm text-destructive">{ERRORS[erro] ?? "Erro ao vincular."}</p>}
        <form className="flex max-w-md gap-2">
          <Input name="q" defaultValue={q} placeholder="Buscar pelo nome (ex.: Riviera)" />
          <Button type="submit" variant="secondary">Buscar</Button>
        </form>
        {unlinked.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhum customer livre encontrado. Use “Atualizar lista do PortaOne”.</p>
        ) : (
          <ul className="divide-y rounded-md border">
            {unlinked.map((c) => (
              <li key={c.iCustomer} className="flex items-center gap-3 p-2">
                <span className="flex-1 text-sm">{c.name} <span className="text-muted-foreground">(#{c.iCustomer})</span></span>
                <form action={addLocationAction.bind(null, id)} className="flex gap-2">
                  <input type="hidden" name="iCustomer" value={c.iCustomer} />
                  <Input name="name" defaultValue={suggestName(c.name)} className="w-48" aria-label="Nome do local" />
                  <Button type="submit" size="sm">Vincular</Button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
