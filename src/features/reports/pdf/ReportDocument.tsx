import type React from "react";
import { Document, Image, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import { formatBRL } from "@/lib/money";
import { formatDuration, formatSaoPaulo } from "@/lib/time";
import type { CallRow, MoneyRow, ReportBranding, ReportData, ReportLocation } from "../types";
import { LOGO_ASPECT, LOGO_DATA_URI } from "./logo";

/* Medidas em pontos (A4 = 842 de altura). */
const PAGE_H = 842;
const PAD_TOP = 36;
const COMPACT_HEADER_H = 34; // logo 14 + borda/padding 6,5 + margem 12 (páginas 2+)
const FOOTER_BASE = 14; // borda + linha da numeração
const FOOTER_LINE_H = 9;
const SLACK = 33;

const footerHeight = (b: ReportBranding) => FOOTER_BASE + b.footerLines.length * FOOTER_LINE_H;
const padBottom = (b: ReportBranding) => 28 + footerHeight(b);

/** Pontos úteis para conteúdo nas páginas de locais (já descontados cabeçalho compacto e rodapé). */
export function pageCap(b: ReportBranding): number {
  return PAGE_H - PAD_TOP - padBottom(b) - COMPACT_HEADER_H - SLACK;
}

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
  footer: { position: "absolute", bottom: 20, left: 36, right: 36, borderTopWidth: 0.5, borderTopColor: "#ccc", paddingTop: 3, fontSize: 7, color: "#777" },
  footerLine: { height: FOOTER_LINE_H },
  footerPage: { height: FOOTER_BASE - 3, textAlign: "right" },
  brandRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingBottom: 8, marginBottom: 12, borderBottomWidth: 0.8, borderBottomColor: "#111" },
  brandTitle: { fontSize: 12, fontFamily: "Helvetica-Bold", textAlign: "right" },
  brandLine: { fontSize: 8, color: "#555", textAlign: "right", marginTop: 1.5 },
  compactRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 12, borderBottomWidth: 0.5, borderBottomColor: "#ccc", paddingBottom: 6 },
  empty: { color: "#555", fontStyle: "italic", paddingVertical: 3 },
  warn: { color: "#b00020", fontFamily: "Helvetica-Bold" },
});

const CALL_COLS = [
  { key: "account", label: "Conta / DID", w: 72 },
  { key: "cli", label: "De", w: 70 },
  { key: "cld", label: "Para", w: 76 },
  { key: "desc", label: "Descrição", w: 136 },
  { key: "time", label: "Data/hora", w: 80 },
  { key: "dur", label: "Duração", w: 41 },
  { key: "amount", label: "R$", w: 48 },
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
export function paginate(items: Item[], cap: number): Item[][] {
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
    if (used + need > cap && pages.at(-1)!.length > 0) {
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

function Footer({ branding }: { branding: ReportBranding }) {
  return (
    <View style={s.footer} fixed>
      {branding.footerLines.map((line, i) => (
        <Text key={i} style={s.footerLine}>{line}</Text>
      ))}
      <Text style={s.footerPage} render={({ pageNumber, totalPages }) => `Página ${pageNumber} de ${totalPages}`} />
    </View>
  );
}

const LOGO_FULL_H = 30;
const LOGO_COMPACT_H = 14;

/** Cabeçalho completo (primeira página): logotipo à esquerda; título e linhas à direita. */
function FullHeader({ branding }: { branding: ReportBranding }) {
  const hasText = branding.title !== "" || branding.headerLines.length > 0;
  if (!branding.showLogo && !hasText) return null;
  return (
    <View style={s.brandRow}>
      {branding.showLogo ? <Image src={LOGO_DATA_URI} style={{ height: LOGO_FULL_H, width: LOGO_FULL_H * LOGO_ASPECT }} /> : <View />}
      <View style={{ flex: 1, marginLeft: 16 }}>
        {branding.title !== "" && <Text style={s.brandTitle}>{branding.title}</Text>}
        {branding.headerLines.map((l, i) => (
          <Text key={i} style={s.brandLine}>{l}</Text>
        ))}
      </View>
    </View>
  );
}

/** Cabeçalho compacto (páginas seguintes): logotipo pequeno e identificação da conta. */
function CompactHeader({ branding, label }: { branding: ReportBranding; label: string }) {
  return (
    <View style={s.compactRow}>
      {branding.showLogo ? <Image src={LOGO_DATA_URI} style={{ height: LOGO_COMPACT_H, width: LOGO_COMPACT_H * LOGO_ASPECT }} /> : <View />}
      <Text style={{ fontSize: 8, color: "#555" }}>{label}</Text>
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
        <Text key={col.key} style={[{ width: col.w, paddingRight: 3, maxLines: 1, textOverflow: "ellipsis" }, col.key === "amount" ? s.right : {}]}>{v[col.key]}</Text>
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
  const due = data.dueDate ? data.dueDate.split("-").reverse().join("/") : null; // pré-pago não tem vencimento
  const first = formatSaoPaulo(data.period.startsAt).slice(0, 10);
  const withLoc = <T extends MoneyRow>(rows: T[], where: string) => rows.map((r) => ({ ...r, where }));
  const adjustments = data.locations.flatMap((l) => withLoc(l.adjustments, l.name));
  const credits = data.locations.flatMap((l) => withLoc(l.credits, l.name));
  const multi = data.locations.length > 1;
  const showBalance = data.locations.some((l) => l.balance !== null); // pós-pago não mostra saldo

  return (
    <Document title={`Conta de telefonia — ${data.client.name}`} author="Voipel">
      <Page size="A4" style={[s.page, { paddingBottom: padBottom(data.branding) }]}>
        <FullHeader branding={data.branding} />
        <Text style={s.h1}>{data.client.name}</Text>
        <Text style={s.muted}>Conta de telefonia — período de {first} a {lastDay}</Text>
        <Text style={s.muted}>{due ? `Vencimento: ${due} · ` : ""}Gerado em {formatSaoPaulo(data.generatedAt)}</Text>

        <Text style={s.h2}>Resumo{multi ? " por local" : ""}</Text>
        <View style={s.head}>
          <Text style={{ flex: 1 }}>Local</Text>
          <Text style={[{ width: 80 }, s.right]}>Chamadas</Text>
          <Text style={[{ width: 80 }, s.right]}>Ajustes</Text>
          <Text style={[{ width: 80 }, s.right]}>Subtotal</Text>
          {showBalance && <Text style={[{ width: 90 }, s.right]}>Saldo disponível</Text>}
        </View>
        {data.locations.map((l) => (
          <View key={l.iCustomer} style={s.row} wrap={false}>
            <Text style={{ flex: 1 }}>{l.name}</Text>
            <Text style={[{ width: 80 }, s.right]}>{formatBRL(l.totals.calls)}</Text>
            <Text style={[{ width: 80 }, s.right]}>{formatBRL(l.totals.adjustments)}</Text>
            <Text style={[{ width: 80 }, s.right]}>{formatBRL(l.totals.subtotal)}</Text>
            {showBalance && <Text style={[{ width: 90 }, s.right]}>{l.balance === null ? "—" : formatBRL(l.balance)}</Text>}
          </View>
        ))}
        <View style={[s.total, { marginTop: 4 }]}>
          <Text>TOTAL (chamadas + ajustes)</Text>
          <Text>{formatBRL(data.totals.total)}</Text>
        </View>

        <Text style={s.h2}>Credits / Adjustments</Text>
        <MoneyTable rows={adjustments} empty="Nenhum ajuste no período." />
        {data.client.billingType === "prepaid" && (
          <>
            <Text style={s.h2}>Pagamentos / créditos manuais</Text>
            <MoneyTable rows={credits} empty="Nenhum pagamento ou crédito no período." />
            <Text style={[s.muted, { marginTop: 3 }]}>Pagamentos e créditos não são abatidos do total acima.</Text>
          </>
        )}
        {data.unclassified.count > 0 && (
          <Text style={[s.warn, { marginTop: 8 }]}>
            Atenção: {data.unclassified.count} lançamento(s) de tipo não reconhecido, somando {formatBRL(data.unclassified.total)}, não constam neste extrato. Conferir no PortaOne.
          </Text>
        )}

        <Footer branding={data.branding} />
      </Page>
      {paginate(data.locations.flatMap(itemsFor), pageCap(data.branding)).map((items, pi) => (
        <Page key={pi} size="A4" style={[s.page, { paddingBottom: padBottom(data.branding) }]}>
          <CompactHeader branding={data.branding} label={`${data.client.name} · ${first} a ${lastDay}`} />
          {items.map(renderItem)}
          <Footer branding={data.branding} />
        </Page>
      ))}
    </Document>
  );
}
