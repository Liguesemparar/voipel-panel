import { describe, expect, it } from "vitest";
import { reportSettings } from "@/db/schema";
import {
  DEFAULT_REPORT_SETTINGS,
  getReportSettings,
  saveReportSettings,
  toBranding,
} from "@/features/settings/report-settings";
import { setupTestDb } from "../db/helpers";

const t = setupTestDb();

describe("getReportSettings", () => {
  it("sem linha salva devolve os padrões da LigueSemParar", async () => {
    const s = await getReportSettings(t.db);
    expect(s).toEqual(DEFAULT_REPORT_SETTINGS);
    expect(s.headerTitle).toMatch(/LigueSemParar/);
    expect(s.showLogo).toBe(true);
    expect(s.headerText).toContain("suporte@liguesemparar.com.br");
  });
});

describe("saveReportSettings", () => {
  it("grava, normaliza as linhas (apara espaços, descarta vazias) e relê", async () => {
    await saveReportSettings(
      t.db,
      { headerTitle: "  Minha Empresa  ", headerText: " linha 1 \n\n   \nlinha 2\n", footerText: "rodapé A\n  rodapé B  ", showLogo: false },
      "u1",
    );
    const s = await getReportSettings(t.db);
    expect(s).toEqual({ headerTitle: "Minha Empresa", headerText: "linha 1\nlinha 2", footerText: "rodapé A\nrodapé B", showLogo: false });
  });

  it("salvar de novo atualiza a mesma linha (configuração única)", async () => {
    const base = { headerTitle: "A", headerText: "", footerText: "", showLogo: true };
    await saveReportSettings(t.db, base, "u1");
    await saveReportSettings(t.db, { ...base, headerTitle: "B" }, "u2");
    const rows = await t.db.select().from(reportSettings);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ headerTitle: "B", updatedBy: "u2" });
  });

  it("campos podem ficar vazios (sem título/cabeçalho/rodapé)", async () => {
    await saveReportSettings(t.db, { headerTitle: "", headerText: "", footerText: "", showLogo: true }, "u1");
    expect(await getReportSettings(t.db)).toEqual({ headerTitle: "", headerText: "", footerText: "", showLogo: true });
  });

  it.each([
    [{ headerTitle: "x".repeat(81) }, /headerTitle/],
    [{ headerText: Array.from({ length: 6 }, (_, i) => `l${i}`).join("\n") }, /headerText/],
    [{ headerText: "x".repeat(121) }, /headerText/],
    [{ footerText: Array.from({ length: 4 }, (_, i) => `l${i}`).join("\n") }, /footerText/],
    [{ footerText: "x".repeat(161) }, /footerText/],
  ])("limites: %j é rejeitado", async (over, msg) => {
    const base = { headerTitle: "A", headerText: "", footerText: "", showLogo: true };
    await expect(saveReportSettings(t.db, { ...base, ...over }, "u1")).rejects.toThrow(msg);
  });
});

describe("toBranding", () => {
  it("separa o texto em linhas para o PDF", () => {
    expect(toBranding({ headerTitle: "T", headerText: "a\nb", footerText: "c", showLogo: true })).toEqual({
      title: "T",
      headerLines: ["a", "b"],
      footerLines: ["c"],
      showLogo: true,
    });
    expect(toBranding({ headerTitle: "", headerText: "", footerText: "", showLogo: false })).toEqual({
      title: "",
      headerLines: [],
      footerLines: [],
      showLogo: false,
    });
  });
});
