import { ZodError } from "zod";
import { getDb } from "@/db/client";
import { UnauthorizedError } from "@/features/auth/session";
import { renderReportPdf } from "@/features/reports/pdf/render";
import { sampleReportData } from "@/features/reports/sample";
import { getReportSettings, reportSettingsInput, toBranding } from "@/features/settings/report-settings";
import { requireApiUser } from "@/lib/auth-server";

const json = (error: string, status: number) => Response.json({ error }, { status });

async function pdf(settings: Parameters<typeof toBranding>[0]) {
  const buf = await renderReportPdf(sampleReportData(toBranding(settings)));
  return new Response(new Uint8Array(buf), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": 'inline; filename="previa-relatorio.pdf"', "Cache-Control": "no-store" },
  });
}

async function authed(req: Request): Promise<Response | null> {
  try {
    await requireApiUser(req.headers);
    return null;
  } catch (e) {
    if (e instanceof UnauthorizedError) return json("Não autenticado.", 401);
    throw e;
  }
}

/** Pré-visualização com as configurações já salvas. */
export async function GET(req: Request) {
  const denied = await authed(req);
  if (denied) return denied;
  return pdf(await getReportSettings(getDb()));
}

/** Pré-visualização com os valores do formulário, sem salvar. */
export async function POST(req: Request) {
  const denied = await authed(req);
  if (denied) return denied;
  const f = await req.formData();
  try {
    const settings = reportSettingsInput.parse({
      headerTitle: String(f.get("headerTitle") ?? ""),
      headerText: String(f.get("headerText") ?? ""),
      footerText: String(f.get("footerText") ?? ""),
      showLogo: f.has("showLogo") && f.get("showLogo") !== "false",
    });
    return await pdf(settings);
  } catch (e) {
    if (e instanceof ZodError) return json(e.issues.map((i) => i.message).join(" "), 400);
    throw e;
  }
}
