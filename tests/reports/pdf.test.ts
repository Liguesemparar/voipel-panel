import { describe, expect, it } from "vitest";
import { PDFParse } from "pdf-parse";
import { renderReportPdf } from "@/features/reports/pdf/render";
import { pageCap } from "@/features/reports/pdf/ReportDocument";
import type { CallRow, ReportBranding, ReportData, ReportLocation } from "@/features/reports/types";
import { periodStartingIn } from "@/lib/time";

const period = periodStartingIn(2026, 10, 1);

const BRANDING: ReportBranding = {
  title: "LigueSemParar",
  headerLines: ["(11) 4118-3088 · suporte@liguesemparar.com.br", "liguesemparar.com.br"],
  footerLines: ["Dúvidas sobre o seu extrato? Fale com o suporte."],
  showLogo: true,
};

const call = (i: number, amount = "0.300000"): CallRow => ({
  connectTime: new Date(Date.UTC(2026, 9, 2, 12, 0, 0) + i * 60_000),
  accountId: "55000000000490",
  cli: "2155550161",
  cld: `5521${String(900000000 + i)}`,
  description: "2_BR-21_Outras-Cell",
  seconds: 60,
  amount,
});

function location(over: Partial<ReportLocation> = {}): ReportLocation {
  return {
    name: "Loja Centro",
    iCustomer: 28518,
    balance: "75.840000",
    outgoing: [],
    incoming: [],
    adjustments: [],
    credits: [],
    totals: { calls: "0.000000", adjustments: "0.000000", subtotal: "0.000000" },
    ...over,
  };
}

function data(locations: ReportLocation[], totals: Partial<ReportData["totals"]> = {}, branding: ReportBranding = BRANDING, billingType: "prepaid" | "postpaid" = "prepaid"): ReportData {
  return {
    client: { name: "Casa das Chaves", billingType },
    period,
    dueDate: billingType === "postpaid" ? "2026-11-07" : null,
    generatedAt: new Date("2026-11-05T12:00:00Z"),
    locations,
    totals: { calls: "0.000000", adjustments: "0.000000", total: "0.000000", credits: "0.000000", ...totals },
    branding,
    unclassified: { count: 0, total: "0.000000" },
  };
}

async function textOf(pdf: Buffer): Promise<{ text: string; pages: number; pageTexts: string[] }> {
  const parser = new PDFParse({ data: new Uint8Array(pdf) });
  const res = await parser.getText();
  await parser.destroy();
  return { text: res.text, pages: res.total, pageTexts: res.pages.map((p: { text: string }) => p.text) };
}

const hasImage = (pdf: Buffer) => pdf.toString("latin1").includes("/Subtype /Image");

describe("renderReportPdf", () => {
  it("pós-pago mostra o vencimento; pré-pago não tem vencimento", async () => {
    const loc = location({ totals: { calls: "0.000000", adjustments: "0.000000", subtotal: "0.000000" } });
    const pos = await textOf(await renderReportPdf(data([loc], {}, BRANDING, "postpaid")));
    expect(pos.text).toContain("Vencimento: 07/11/2026");
    const pre = await textOf(await renderReportPdf(data([loc], {}, BRANDING, "prepaid")));
    expect(pre.text).not.toContain("Vencimento");
    expect(pre.text).toContain("Gerado em");
  });

  it("gera um PDF com cliente, totais e saldo (pré-pago: sem vencimento)", async () => {
    const loc = location({
      outgoing: [call(1, "9.500000")],
      adjustments: [{ at: new Date("2026-10-03T18:49:00Z"), label: "2 LINHAS C/5 CANAIS - 09/2026", amount: "58.000000" }],
      credits: [{ at: new Date("2026-10-03T18:50:00Z"), label: "Crédito manual", amount: "-80.000000" }],
      totals: { calls: "9.500000", adjustments: "58.000000", subtotal: "67.500000" },
    });
    const pdf = await renderReportPdf(data([loc], { calls: "9.500000", adjustments: "58.000000", total: "67.500000", credits: "-80.000000" }));
    expect(pdf.subarray(0, 4).toString()).toBe("%PDF");
    const { text } = await textOf(pdf);
    expect(text).toContain("Casa das Chaves");
    expect(text).toContain("R$ 67,50");
    expect(text).not.toContain("07/11/2026");
    expect(text).toContain("R$ 75,84");
    expect(text).toContain("2 LINHAS C/5 CANAIS - 09/2026");
    expect(text).toContain("-R$ 80,00");
  });

  it("pré-pago mostra a seção de pagamentos/créditos e o aviso de que não abatem o total", async () => {
    const loc = location({ credits: [{ at: new Date("2026-10-03T18:50:00Z"), label: "Crédito manual", amount: "-80.000000" }] });
    const { text } = await textOf(await renderReportPdf(data([loc], { credits: "-80.000000" })));
    expect(text).toContain("Pagamentos / créditos manuais");
    expect(text).toContain("Pagamentos e créditos não são abatidos do total acima.");
    expect(text).toContain("-R$ 80,00");
  });

  it("pós-pago NÃO mostra a seção de pagamentos/créditos nem o aviso sobre eles", async () => {
    const { text } = await textOf(await renderReportPdf(data([location({ balance: null })], {}, BRANDING, "postpaid")));
    expect(text).not.toContain("Pagamentos / créditos manuais");
    expect(text).not.toContain("Pagamentos e créditos não são abatidos");
    expect(text).toContain("Credits / Adjustments"); // ajustes (cobranças) continuam
  });

  it("a coluna 'Saldo disponível' só aparece quando algum local tem saldo (pós-pago não tem)", async () => {
    const pos = await textOf(await renderReportPdf(data([location({ balance: null })], {}, BRANDING, "postpaid")));
    expect(pos.text).not.toContain("Saldo disponível");
    const pre = await textOf(await renderReportPdf(data([location({ balance: "75.840000" })])));
    expect(pre.text).toContain("Saldo disponível");
    expect(pre.text).toContain("R$ 75,84");
  });

  it("sem chamadas efetuadas mostra aviso e total R$ 0,00", async () => {
    const pdf = await renderReportPdf(data([location({ incoming: [call(1, "0")] })]));
    const { text } = await textOf(pdf);
    expect(text).toContain("Nenhuma chamada efetuada no período");
    expect(text).toContain("R$ 0,00");
  });

  it("4.000 linhas renderizam em menos de 30 s e paginam", async () => {
    const outgoing = Array.from({ length: 4000 }, (_, i) => call(i));
    const loc = location({ outgoing, totals: { calls: "1200.000000", adjustments: "0.000000", subtotal: "1200.000000" } });
    const started = Date.now();
    const pdf = await renderReportPdf(data([loc], { calls: "1200.000000", total: "1200.000000" }));
    expect(Date.now() - started).toBeLessThan(30_000);
    const { pages } = await textOf(pdf);
    expect(pages).toBeGreaterThan(40);
  }, 60_000);

  it("locais pequenos dividem páginas: 16 locais com poucas chamadas cabem em até 5 páginas (eram 23)", async () => {
    const locs = Array.from({ length: 16 }, (_, i) =>
      location({
        name: `Local ${i + 1}`,
        iCustomer: 1000 + i,
        balance: null,
        outgoing: Array.from({ length: i % 4 }, (_, j) => call(j)),
        incoming: i % 3 === 0 ? [call(1, "0")] : [],
        totals: { calls: "1.000000", adjustments: "0.000000", subtotal: "1.000000" },
      }),
    );
    const { pages, text } = await textOf(await renderReportPdf(data(locs)));
    expect(pages).toBeLessThanOrEqual(5); // resumo + ~2.400 pt de conteúdo ≈ 4 páginas
    for (let i = 1; i <= 16; i++) expect(text).toContain(`Local ${i}`);
  });

  it("continuação de tabela longa repete o cabeçalho e o título", async () => {
    const loc = location({ outgoing: Array.from({ length: 130 }, (_, i) => call(i)), totals: { calls: "39.000000", adjustments: "0.000000", subtotal: "39.000000" } });
    const { text } = await textOf(await renderReportPdf(data([loc])));
    expect(text.match(/Conta \/ DID/g)!.length).toBeGreaterThanOrEqual(3);
    expect(text).toContain("continuação");
    expect(text).toContain("Subtotal de chamadas — Loja Centro");
  });

  it("avisa no PDF quando há lançamentos de tipo desconhecido fora do total", async () => {
    const d = data([location()]);
    d.unclassified = { count: 2, total: "12.340000" };
    const { text } = await textOf(await renderReportPdf(d));
    expect(text).toContain("não constam");
    expect(text).toContain("R$ 12,34");
  });

  it("sem lançamentos desconhecidos não mostra o aviso", async () => {
    const { text } = await textOf(await renderReportPdf(data([location()])));
    expect(text).not.toContain("não constam");
  });

  describe("cabeçalho, rodapé e logotipo configuráveis", () => {
    const longLoc = () =>
      location({ outgoing: Array.from({ length: 130 }, (_, i) => call(i)), totals: { calls: "39.000000", adjustments: "0.000000", subtotal: "39.000000" } });

    it("a primeira página traz o logotipo, o título e as linhas do cabeçalho", async () => {
      const pdf = await renderReportPdf(data([longLoc()]));
      const { pageTexts } = await textOf(pdf);
      expect(hasImage(pdf)).toBe(true);
      expect(pageTexts[0]).toContain("LigueSemParar");
      expect(pageTexts[0]).toContain("(11) 4118-3088 · suporte@liguesemparar.com.br");
      expect(pageTexts[0]).toContain("liguesemparar.com.br");
    });

    it("as demais páginas usam um cabeçalho compacto (cliente e período), sem repetir as linhas completas", async () => {
      const { pageTexts } = await textOf(await renderReportPdf(data([longLoc()])));
      expect(pageTexts.length).toBeGreaterThanOrEqual(3);
      expect(pageTexts[1]).toContain("Casa das Chaves");
      expect(pageTexts[1]).not.toContain("(11) 4118-3088");
    });

    it("o rodapé configurado aparece em todas as páginas, junto da numeração", async () => {
      const { pageTexts } = await textOf(await renderReportPdf(data([longLoc()])));
      pageTexts.forEach((txt, i) => {
        expect(txt).toContain("Dúvidas sobre o seu extrato? Fale com o suporte.");
        expect(txt).toContain(`Página ${i + 1} de ${pageTexts.length}`);
      });
    });

    it("sem logotipo (showLogo=false) o PDF não embute imagem", async () => {
      const pdf = await renderReportPdf(data([location()], {}, { ...BRANDING, showLogo: false }));
      expect(hasImage(pdf)).toBe(false);
    });

    it("tudo vazio gera PDF válido, só com a numeração no rodapé", async () => {
      const empty: ReportBranding = { title: "", headerLines: [], footerLines: [], showLogo: false };
      const { text, pages } = await textOf(await renderReportPdf(data([location()], {}, empty)));
      expect(pages).toBeGreaterThanOrEqual(1);
      expect(text).toContain("Casa das Chaves");
      expect(text).toContain("Página 1 de");
    });

    it("rodapé com mais linhas reduz a capacidade de linhas por página (nada colide com o rodapé)", () => {
      const lines = (n: number): ReportBranding => ({ ...BRANDING, footerLines: Array.from({ length: n }, (_, i) => `r${i}`) });
      expect(pageCap(lines(3))).toBeLessThan(pageCap(lines(1)));
      expect(pageCap(lines(1))).toBeLessThan(pageCap(lines(0)));
    });
  });

  it("textos longos não quebram a linha da tabela (uma linha por chamada, sem criar páginas a mais)", async () => {
    const short = Array.from({ length: 54 }, (_, i) => call(i));
    const long = short.map((c) => ({
      ...c,
      description: "1_BR-11_SPO_TELEFONICA-Fixed-DESCRICAO-MUITO-LONGA-QUE-NAO-CABE-NA-COLUNA",
      cli: "00546235162661234567890",
    }));
    const mk = (rows: CallRow[]) => data([location({ outgoing: rows, totals: { calls: "16.2", adjustments: "0", subtotal: "16.2" } })]);
    const a = await textOf(await renderReportPdf(mk(short)));
    const b = await textOf(await renderReportPdf(mk(long)));
    expect(b.pages).toBe(a.pages);
  });
});
