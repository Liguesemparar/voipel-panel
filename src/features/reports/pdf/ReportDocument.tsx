import type React from "react";
import { Document, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import { formatBRL } from "@/lib/money";
import { formatDuration, formatSaoPaulo } from "@/lib/time";
import type { CallRow, MoneyRow, ReportData, ReportLocation } from "../types";

const s = StyleSheet.create({
  page: { padding: 36, paddingBottom: 48, fontSize: 8, fontFamily: "Helvetica", color: "#111" },
  h1: { fontSize: 15, fontFamily: "Helvetica-Bold", marginBottom: 2 },
  muted: { color: "#555" },
  h2: { fontSize: 10.5, fontFamily: "Helvetica-Bold", marginTop: 14, marginBottom: 4 },
  h3: { fontSize: 9, fontFamily: "Helvetica-Bold", marginTop: 8, marginBottom: 3 },
  row: { flexDirection: "row", paddingVertical: 1.5, borderBottomWidth: 0.4, borderBottomColor: "#ddd" },
  head: { flexDirection: "row", paddingVertical: 2, backgroundColor: "#eef1f5", fontFamily: "Helvetica-Bold" },
  right: { textAlign: "right" },
  total: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 3, fontFamily: "Helvetica-Bold" },
  footer: { position: "absolute", bottom: 20, left: 36, right: 36, flexDirection: "row", justifyContent: "space-between", fontSize: 7, color: "#777" },
  empty: { color: "#555", fontStyle: "italic", paddingVertical: 3 },
  warn: { color: "#b00020", fontFamily: "Helvetica-Bold" },
});

const CALL_COLS = [
  { key: "account", label: "Conta / DID", w: 82 },
  { key: "cli", label: "De", w: 62 },
  { key: "cld", label: "Para", w: 82 },
  { key: "desc", label: "Descrição", w: 126 },
  { key: "time", label: "Data/hora", w: 80 },
  { key: "dur", label: "Duração", w: 42 },
  { key: "amount", label: "R$", w: 49 },
] as const;

function cells(c: CallRow): Record<(typeof CALL_COLS)[number]["key"], string> {
  return {
    account: c.accountId ?? "",
    cli: c.cli ?? "",
    cld: c.cld ?? "",
    desc: c.description ?? "",
    time: formatSaoPaulo(c.connectTime),
    dur: formatDuration(c.seconds),
    amount: formatBRL(c.amount),
  };
}

function MoneyTable({ rows, empty }: { rows: (MoneyRow & { where?: string })[]; empty: string }) {
  if (rows.length === 0) return <Text style={s.empty}>{empty}</Text>;
  return (
    <View>
      {rows.map((r, i) => (
        <View key={i} style={s.row} wrap={false}>
          <Text style={{ width: 90 }}>{formatSaoPaulo(r.at)}</Text>
          <Text style={{ flex: 1 }}>{r.where ? `${r.where} — ${r.label}` : r.label}</Text>
          <Text style={[{ width: 70 }, s.right]}>{formatBRL(r.amount)}</Text>
        </View>
      ))}
    </View>
  );
}

/* ---- Paginação explícita: o react-pdf fica quadrático em seções enormes; aqui o custo é linear ---- */

type Item =
  | { t: "loc"; name: string }
  | { t: "section"; label: string; cont?: boolean }
  | { t: "head" }
  | { t: "row"; call: CallRow }
  | { t: "subtotal"; name: string; value: string }
  | { t: "empty"; text: string };

const COST = { loc: 28, section: 20, head: 14, row: 12.2, subtotal: 18, empty: 18 } as const;
const PAGE_CAP = 725; // pontos úteis por página (A4 menos margens e rodapé)

function itemsFor(loc: ReportLocation): Item[] {
  const items: Item[] = [{ t: "loc", name: loc.name }, { t: "section", label: "Chamadas efetuadas" }];
  if (loc.outgoing.length === 0) items.push({ t: "empty", text: "Nenhuma chamada efetuada no período." });
  else items.push({ t: "head" }, ...loc.outgoing.map((call) => ({ t: "row", call }) as Item));
  items.push({ t: "subtotal", name: loc.name, value: formatBRL(loc.totals.calls) });
  if (loc.incoming.length > 0) {
    items.push({ t: "section", label: "Chamadas recebidas" }, { t: "head" }, ...loc.incoming.map((call) => ({ t: "row", call }) as Item));
  }
  return items;
}

/** Distribui os itens em páginas; tabela que atravessa a página recomeça com título e cabeçalho. */
export function paginate(items: Item[]): Item[][] {
  const pages: Item[][] = [[]];
  let used = 0;
  let section: Extract<Item, { t: "section" }> | undefined;
  for (const it of items) {
    const cost = COST[it.t];
    const need =
      it.t === "loc" ? cost + COST.section + COST.head + 3 * COST.row
      : it.t === "section" ? cost + COST.head + 3 * COST.row
      : it.t === "head" ? cost + 2 * COST.row
      : cost;
    if (used + need > PAGE_CAP && pages.at(-1)!.length > 0) {
      pages.push([]);
      used = 0;
      if (it.t === "row" && section) {
        pages.at(-1)!.push({ ...section, cont: true }, { t: "head" });
        used = COST.section + COST.head;
      }
    }
    pages.at(-1)!.push(it);
    used += cost;
    if (it.t === "section") section = it;
  }
  return pages;
}

function Footer({ data, first, lastDay }: { data: ReportData; first: string; lastDay: string }) {
  return (
    <View style={s.footer} fixed>
      <Text>{data.client.name} · {first} a {lastDay}</Text>
      <Text render={({ pageNumber, totalPages }) => `Página ${pageNumber} de ${totalPages}`} />
    </View>
  );
}

function CallHead() {
  return (
    <View style={s.head}>
      {CALL_COLS.map((col) => (
        <Text key={col.key} style={[{ width: col.w }, col.key === "amount" ? s.right : {}]}>{col.label}</Text>
      ))}
    </View>
  );
}

function CallLine({ call }: { call: CallRow }) {
  const v = cells(call);
  return (
    <View style={s.row}>
      {CALL_COLS.map((col) => (
        <Text key={col.key} style={[{ width: col.w }, col.key === "amount" ? s.right : {}]}>{v[col.key]}</Text>
      ))}
    </View>
  );
}

function renderItem(it: Item, i: number) {
  switch (it.t) {
    case "loc":
      return <Text key={i} style={s.h2}>{it.name}</Text>;
    case "section":
      return <Text key={i} style={s.h3}>{it.label}{it.cont ? " (continuação)" : ""}</Text>;
    case "head":
      return <CallHead key={i} />;
    case "row":
      return <CallLine key={i} call={it.call} />;
    case "subtotal":
      return (
        <View key={i} style={s.total}>
          <Text>Subtotal de chamadas — {it.name}</Text>
          <Text>{it.value}</Text>
        </View>
      );
    case "empty":
      return <Text key={i} style={s.empty}>{it.text}</Text>;
  }
}

export function ReportDocument({ data }: { data: ReportData }) {
  const lastDay = data.period.lastDay.split("-").reverse().join("/");
  const due = data.dueDate.split("-").reverse().join("/");
  const first = formatSaoPaulo(data.period.startsAt).slice(0, 10);
  const withLoc = <T extends MoneyRow>(rows: T[], where: string) => rows.map((r) => ({ ...r, where }));
  const adjustments = data.locations.flatMap((l) => withLoc(l.adjustments, l.name));
  const credits = data.locations.flatMap((l) => withLoc(l.credits, l.name));
  const multi = data.locations.length > 1;

  return (
    <Document title={`Extrato ${data.client.name}`} author="Voipel">
      <Page size="A4" style={s.page}>
        <Text style={s.h1}>{data.client.name}</Text>
        <Text style={s.muted}>Extrato de utilização — período de {first} a {lastDay}</Text>
        <Text style={s.muted}>Vencimento: {due} · Gerado em {formatSaoPaulo(data.generatedAt)}</Text>

        <Text style={s.h2}>Resumo{multi ? " por local" : ""}</Text>
        <View style={s.head}>
          <Text style={{ flex: 1 }}>Local</Text>
          <Text style={[{ width: 80 }, s.right]}>Chamadas</Text>
          <Text style={[{ width: 80 }, s.right]}>Ajustes</Text>
          <Text style={[{ width: 80 }, s.right]}>Subtotal</Text>
          <Text style={[{ width: 90 }, s.right]}>Saldo disponível</Text>
        </View>
        {data.locations.map((l) => (
          <View key={l.iCustomer} style={s.row} wrap={false}>
            <Text style={{ flex: 1 }}>{l.name}</Text>
            <Text style={[{ width: 80 }, s.right]}>{formatBRL(l.totals.calls)}</Text>
            <Text style={[{ width: 80 }, s.right]}>{formatBRL(l.totals.adjustments)}</Text>
            <Text style={[{ width: 80 }, s.right]}>{formatBRL(l.totals.subtotal)}</Text>
            <Text style={[{ width: 90 }, s.right]}>{l.balance === null ? "—" : formatBRL(l.balance)}</Text>
          </View>
        ))}
        <View style={[s.total, { marginTop: 4 }]}>
          <Text>TOTAL (chamadas + ajustes)</Text>
          <Text>{formatBRL(data.totals.total)}</Text>
        </View>

        <Text style={s.h2}>Credits / Adjustments</Text>
        <MoneyTable rows={adjustments} empty="Nenhum ajuste no período." />
        <Text style={s.h2}>Pagamentos / créditos manuais</Text>
        <MoneyTable rows={credits} empty="Nenhum pagamento ou crédito no período." />
        <Text style={[s.muted, { marginTop: 3 }]}>Pagamentos e créditos não são abatidos do total acima.</Text>
        {data.unclassified.count > 0 && (
          <Text style={[s.warn, { marginTop: 8 }]}>
            Atenção: {data.unclassified.count} lançamento(s) de tipo não reconhecido, somando {formatBRL(data.unclassified.total)}, não constam neste extrato. Conferir no PortaOne.
          </Text>
        )}

        <Footer data={data} first={first} lastDay={lastDay} />
      </Page>
      {paginate(data.locations.flatMap(itemsFor)).map((items, pi) => (
        <Page key={pi} size="A4" style={s.page}>
          {items.map(renderItem)}
          <Footer data={data} first={first} lastDay={lastDay} />
        </Page>
      ))}
    </Document>
  );
}
