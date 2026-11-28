import { z } from "zod";
import type { Db } from "@/db/client";
import { reportSettings } from "@/db/schema";
import type { ReportBranding } from "@/features/reports/types";

import { DEFAULT_REPORT_SETTINGS, FOOTER_LINE_MAX, FOOTER_MAX_LINES, HEADER_LINE_MAX, HEADER_MAX_LINES, TITLE_MAX, type ReportSettings } from "./report-settings-shared";

export { DEFAULT_REPORT_SETTINGS, FOOTER_LINE_MAX, FOOTER_MAX_LINES, HEADER_LINE_MAX, HEADER_MAX_LINES, TITLE_MAX };
export type { ReportSettings };

const splitLines = (text: string) =>
  text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

const multiline = (maxLines: number, maxLen: number) =>
  z
    .string()
    .transform((t) => splitLines(t))
    .refine((l) => l.length <= maxLines, `No máximo ${maxLines} linhas`)
    .refine((l) => l.every((x) => x.length <= maxLen), `Cada linha pode ter no máximo ${maxLen} caracteres`)
    .transform((l) => l.join("\n"));

export const reportSettingsInput = z.object({
  headerTitle: z.string().trim().max(TITLE_MAX, `No máximo ${TITLE_MAX} caracteres`),
  headerText: multiline(HEADER_MAX_LINES, HEADER_LINE_MAX),
  footerText: multiline(FOOTER_MAX_LINES, FOOTER_LINE_MAX),
  showLogo: z.boolean(),
});

export async function getReportSettings(db: Db): Promise<ReportSettings> {
  const [row] = await db.select().from(reportSettings);
  if (!row) return { ...DEFAULT_REPORT_SETTINGS };
  return { headerTitle: row.headerTitle, headerText: row.headerText, footerText: row.footerText, showLogo: row.showLogo };
}

export async function saveReportSettings(
  db: Db,
  input: z.input<typeof reportSettingsInput>,
  userId: string,
): Promise<ReportSettings> {
  const data = reportSettingsInput.parse(input);
  const values = { id: "default", ...data, updatedBy: userId, updatedAt: new Date() };
  await db.insert(reportSettings).values(values).onConflictDoUpdate({ target: reportSettings.id, set: values });
  return data;
}

export function toBranding(s: ReportSettings): ReportBranding {
  return { title: s.headerTitle, headerLines: splitLines(s.headerText), footerLines: splitLines(s.footerText), showLogo: s.showLogo };
}
