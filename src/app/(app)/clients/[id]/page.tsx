import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, ChevronRight, FileText, MapPin, Search } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { SelectField } from "@/components/select-field";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getDb } from "@/db/client";
import { BILLING_LABEL } from "@/features/clients/billing";
import { getClientWithLocations } from "@/features/clients/service";
import { selectablePeriods } from "@/features/reports/generate";
import { DEFAULT_KINDS, listXdrs } from "@/features/xdr/service";
import { requireUser } from "@/lib/auth-server";
import { formatBRL } from "@/lib/money";
import type { XdrKind } from "@/lib/portaone/classify";
import { formatDuration, formatSaoPaulo, periodStartingIn } from "@/lib/time";
import { cn } from "@/lib/utils";
import { EditClientDialog } from "../client-dialogs";

export const dynamic = "force-dynamic";

const TYPES: { value: string; label: string; kinds: XdrKind[] }[] = [
  { value: "todos", label: "Todos os lançamentos", kinds: DEFAULT_KINDS },
  { value: "efetuadas", label: "Chamadas efetuadas", kinds: ["call_out"] },
  { value: "recebidas", label: "Chamadas recebidas", kinds: ["call_in"] },
  { value: "ajustes", label: "Ajustes (cobranças)", kinds: ["adjustment"] },
  { value: "creditos", label: "Pagamentos / créditos", kinds: ["credit"] },
  { value: "internas", label: "Pernas internas (técnico)", kinds: ["call_internal"] },
];

const KIND: Record<XdrKind, { label: string; className: string }> = {
  call_out: { label: "Efetuada", className: "bg-accent text-accent-foreground" },
  call_in: { label: "Recebida", className: "bg-emerald-100 text-emerald-800" },
  call_internal: { label: "Interna", className: "bg-muted text-muted-foreground" },
  adjustment: { label: "Ajuste", className: "bg-amber-100 text-amber-800" },
  credit: { label: "Crédito", className: "bg-sky-100 text-sky-800" },
  other: { label: "Outro", className: "bg-muted text-muted-foreground" },
};

type SP = { period?: string; loc?: string; tipo?: string; q?: string; page?: string };

export default async function ClientXdrPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<SP> }) {
  await requireUser();
  const { id } = await params;
  const sp = await searchParams;
  const db = getDb();
  const client = await getClientWithLocations(db, id);
  if (!client) notFound();

  const periods = selectablePeriods(new Date(), client.periodStartDay, 6);
  const key = (p: { year: number; month: number }) => `${p.year}-${String(p.month).padStart(2, "0")}`;
  const chosen = periods.find((p) => key(p) === sp.period) ?? periods[0];
  const postpaid = client.billingType === "postpaid";
  // Pós-pago: créditos são recargas de saldo, não fazem parte da fatura — não há tipo nem cartão para eles.
  const types = TYPES.filter((t) => !(postpaid && t.value === "creditos"));
  const type = types.find((t) => t.value === sp.tipo) ?? types[0];
  const loc = client.locations.find((l) => String(l.iCustomer) === sp.loc);
  const page = Math.max(1, Number(sp.page) || 1);
  const q = sp.q?.trim() ?? "";

  const result = await listXdrs(db, {
    clientId: client.id,
    period: periodStartingIn(chosen.year, chosen.month, client.periodStartDay),
    iCustomer: loc?.iCustomer,
    kinds: type.kinds,
    q,
    page,
    pageSize: 50,
  });

  const href = (over: Partial<SP>) => {
    const p = new URLSearchParams();
    const merged: SP = { period: key(chosen), loc: sp.loc, tipo: sp.tipo, q: q || undefined, ...over };
    for (const [k, v] of Object.entries(merged)) if (v) p.set(k, v);
    return `/clients/${client.id}?${p.toString()}`;
  };
  const from = result.total === 0 ? 0 : (result.page - 1) * result.pageSize + 1;
  const to = Math.min(result.total, result.page * result.pageSize);
  const lastPage = Math.max(1, Math.ceil(result.total / result.pageSize));
  const s = result.summary;

  return (
    <div className="space-y-6">
      <PageHeader
        title={client.name}
        description={`${BILLING_LABEL[client.billingType]} · período a partir do dia ${client.periodStartDay} · vencimento ${client.dueOffsetDays} dias após o fim · ${client.locations.length} ${client.locations.length === 1 ? "local" : "locais"}`}
        actions={
          <>
            <Link href={`/clients/${client.id}/locations`} className={buttonVariants({ variant: "outline", size: "lg" })}>
              <MapPin /> Locais
            </Link>
            <EditClientDialog client={client} />
            <Link href={`/reports?client=${client.id}`} className={buttonVariants({ size: "lg" })}>
              <FileText /> Gerar relatório
            </Link>
          </>
        }
      />

      {client.locations.length === 0 ? (
        <Card>
          <CardContent>
            <EmptyState icon={MapPin} title="Este cliente ainda não tem locais vinculados" description="Vincule customers do PortaOne como locais de acesso para ver os XDRs.">
              <Link href={`/clients/${client.id}/locations`} className={buttonVariants({ variant: "outline" })}>
                <MapPin /> Vincular locais
              </Link>
            </EmptyState>
          </CardContent>
        </Card>
      ) : (
        <>
          <Card>
            <CardContent>
              <form className="grid gap-4 md:grid-cols-[1.3fr_1fr_1.2fr_1.5fr_auto] md:items-end">
                <div className="grid min-w-0 gap-1.5">
                  <Label htmlFor="f-period">Período</Label>
                  <SelectField id="f-period" name="period" defaultValue={key(chosen)} options={periods.map((p) => ({ value: key(p), label: p.label }))} />
                </div>
                <div className="grid min-w-0 gap-1.5">
                  <Label htmlFor="f-loc">Local</Label>
                  <SelectField
                    id="f-loc"
                    name="loc"
                    defaultValue={loc ? String(loc.iCustomer) : "todos"}
                    options={[{ value: "todos", label: "Todos os locais" }, ...client.locations.map((l) => ({ value: String(l.iCustomer), label: l.name }))]}
                  />
                </div>
                <div className="grid min-w-0 gap-1.5">
                  <Label htmlFor="f-tipo">Tipo</Label>
                  <SelectField id="f-tipo" name="tipo" defaultValue={type.value} options={types.map((t) => ({ value: t.value, label: t.label }))} />
                </div>
                <div className="grid min-w-0 gap-1.5">
                  <Label htmlFor="f-q">Buscar</Label>
                  <div className="relative">
                    <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                    <Input id="f-q" name="q" defaultValue={q} placeholder="Número, conta/DID ou descrição" className="h-9 pl-8" />
                  </div>
                </div>
                <div className="flex gap-2">
                  <Button type="submit" size="lg" className="h-9 px-4">Filtrar</Button>
                  <Link href={`/clients/${client.id}`} className={buttonVariants({ variant: "ghost", size: "lg", className: "h-9" })}>Limpar</Link>
                </div>
              </form>
            </CardContent>
          </Card>

          <div className={cn("grid grid-cols-2 gap-3", postpaid ? "lg:grid-cols-3" : "lg:grid-cols-4")}>
            <Stat label="Chamadas efetuadas" value={formatBRL(s.call_out.amount)} hint={`${s.call_out.count.toLocaleString("pt-BR")} chamadas`} />
            <Stat label="Chamadas recebidas" value={s.call_in.count.toLocaleString("pt-BR")} hint="valor R$ 0,00 por chamada" />
            <Stat label="Ajustes (cobranças)" value={formatBRL(s.adjustment.amount)} hint={`${s.adjustment.count} lançamento(s)`} />
            {!postpaid && <Stat label="Pagamentos / créditos" value={formatBRL(s.credit.amount)} hint={`${s.credit.count} lançamento(s) · não abatem o total`} />}
          </div>

          <Card className="gap-0 py-0">
            <CardContent className="px-0">
              {result.rows.length === 0 ? (
                <EmptyState icon={Search} title="Nenhum lançamento encontrado" description="Ajuste o período, o local, o tipo ou a busca." />
              ) : (
                <Table className="text-[13px] [&_td]:px-2.5 [&_th]:px-2.5">
                  <TableHeader>
                    <TableRow>
                      <TableHead>Data/hora</TableHead>
                      {client.locations.length > 1 && <TableHead>Local</TableHead>}
                      <TableHead>Tipo</TableHead>
                      <TableHead>Conta / DID</TableHead>
                      <TableHead>De</TableHead>
                      <TableHead>Para</TableHead>
                      <TableHead>Descrição</TableHead>
                      <TableHead className="text-right">Duração</TableHead>
                      <TableHead className="text-right">Valor</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {result.rows.map((r) => {
                      const money = r.kind === "adjustment" || r.kind === "credit";
                      const k = KIND[r.kind];
                      return (
                        <TableRow key={r.iXdr}>
                          <TableCell className="tabular-nums">{formatSaoPaulo(r.connectTime)}</TableCell>
                          {client.locations.length > 1 && <TableCell>{r.locationName}</TableCell>}
                          <TableCell><Badge variant="secondary" className={cn("border-0", k.className)}>{k.label}</Badge></TableCell>
                          <TableCell className="tabular-nums text-muted-foreground">{money ? "" : r.accountId}</TableCell>
                          <TableCell className="tabular-nums text-muted-foreground">{money ? "" : r.cli}</TableCell>
                          <TableCell className="tabular-nums">{money ? "" : r.cld}</TableCell>
                          <TableCell className="max-w-36 truncate text-muted-foreground" title={money ? (r.cld ?? "") : (r.description ?? "")}>{money ? r.cld : r.description}</TableCell>
                          <TableCell className="text-right tabular-nums text-muted-foreground">{money ? "" : formatDuration(r.seconds)}</TableCell>
                          <TableCell className={cn("text-right tabular-nums", Number(r.amount) === 0 && "text-muted-foreground", Number(r.amount) < 0 && "text-sky-700")}>{formatBRL(r.amount)}</TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              )}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3 text-sm text-muted-foreground">
                <span>
                  Mostrando <span className="tabular-nums">{from.toLocaleString("pt-BR")}–{to.toLocaleString("pt-BR")}</span> de{" "}
                  <span className="tabular-nums">{result.total.toLocaleString("pt-BR")}</span> · {chosen.label} ·{" "}
                  {result.syncedTo ? `sincronizado até ${formatSaoPaulo(result.syncedTo).slice(0, 16)}` : "alguns locais ainda não foram sincronizados"}
                </span>
                <span className="flex items-center gap-2">
                  <PageLink disabled={result.page <= 1} href={href({ page: String(result.page - 1) })}><ChevronLeft /> Anterior</PageLink>
                  <span className="tabular-nums">Página {result.page} de {lastPage}</span>
                  <PageLink disabled={result.page >= lastPage} href={href({ page: String(result.page + 1) })}>Próxima <ChevronRight /></PageLink>
                </span>
              </div>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <Card size="sm">
      <CardContent className="space-y-0.5">
        <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{label}</p>
        <p className="text-xl font-semibold tabular-nums">{value}</p>
        <p className="text-xs text-muted-foreground">{hint}</p>
      </CardContent>
    </Card>
  );
}

function PageLink({ href, disabled, children }: { href: string; disabled: boolean; children: React.ReactNode }) {
  if (disabled) {
    return <span aria-disabled className={cn(buttonVariants({ variant: "outline" }), "pointer-events-none opacity-50")}>{children}</span>;
  }
  return <Link href={href} className={buttonVariants({ variant: "outline" })}>{children}</Link>;
}
