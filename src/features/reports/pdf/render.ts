import { renderToBuffer } from "@react-pdf/renderer";
import type { ReportData } from "../types";
import { ReportDocument } from "./ReportDocument";

export async function renderReportPdf(data: ReportData): Promise<Buffer> {
  return renderToBuffer(ReportDocument({ data }));
}
