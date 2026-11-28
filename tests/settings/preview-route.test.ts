import { beforeEach, describe, expect, it, vi } from "vitest";
import { PDFParse } from "pdf-parse";

const h = vi.hoisted(() => ({ requireUser: vi.fn(), getSettings: vi.fn() }));
vi.mock("@/lib/auth-server", () => ({ requireApiUser: h.requireUser }));
vi.mock("@/db/client", () => ({ getDb: () => ({}) }));
vi.mock("@/features/settings/report-settings", async (orig) => ({ ...(await orig<object>()), getReportSettings: h.getSettings }));

import { GET, POST } from "@/app/api/settings/report-preview/route";
import { UnauthorizedError } from "@/features/auth/session";
import { DEFAULT_REPORT_SETTINGS } from "@/features/settings/report-settings";

const form = (fields: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return new Request("http://x/api/settings/report-preview", { method: "POST", body: f });
};
const text = async (res: Response) => {
  const p = new PDFParse({ data: new Uint8Array(await res.arrayBuffer()) });
  const t = (await p.getText()).text;
  await p.destroy();
  return t;
};

beforeEach(() => {
  h.requireUser.mockReset().mockResolvedValue({ userId: "u1", email: "a@b.c", role: "common" });
  h.getSettings.mockReset().mockResolvedValue({ ...DEFAULT_REPORT_SETTINGS, headerTitle: "Título Salvo" });
});

describe("/api/settings/report-preview", () => {
  it("POST gera um PDF de exemplo com os valores enviados no formulário (sem salvar)", async () => {
    const res = await POST(form({ headerTitle: "Minha Marca", headerText: "Contato 123", footerText: "Rodapé 456", showLogo: "on" }));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/pdf");
    const t = await text(res);
    expect(t).toContain("Minha Marca");
    expect(t).toContain("Contato 123");
    expect(t).toContain("Rodapé 456");
  });

  it("showLogo ausente no formulário significa 'sem logotipo'", async () => {
    const res = await POST(form({ headerTitle: "X", headerText: "", footerText: "" }));
    expect(Buffer.from(await res.arrayBuffer()).toString("latin1")).not.toContain("/Subtype /Image");
  });

  it("GET usa as configurações salvas", async () => {
    const res = await GET(new Request("http://x/api/settings/report-preview"));
    expect(await text(res)).toContain("Título Salvo");
  });

  it("valores acima dos limites → 400 com mensagem", async () => {
    const res = await POST(form({ headerTitle: "x".repeat(200), headerText: "", footerText: "" }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/80/);
  });

  it("sem sessão → 401", async () => {
    h.requireUser.mockRejectedValue(new UnauthorizedError());
    expect((await POST(form({ headerTitle: "x", headerText: "", footerText: "" }))).status).toBe(401);
  });
});
