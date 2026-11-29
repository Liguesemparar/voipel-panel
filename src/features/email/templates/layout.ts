export function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/** Moldura comum dos e-mails (estilos inline: clientes de e-mail ignoram <style> e CSS externo). */
export function layoutHtml(opts: { title: string; brandTitle: string; bodyHtml: string; signatureLines: string[] }): string {
  const sig = [opts.brandTitle, ...opts.signatureLines].filter(Boolean);
  return `<!doctype html>
<html lang="pt-BR">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(opts.title)}</title></head>
<body style="margin:0;padding:24px;background:#f4f5f7;font-family:Arial,Helvetica,sans-serif;color:#1f2937">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
    <table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:8px;border:1px solid #e5e7eb">
      <tr><td style="padding:20px 28px;border-bottom:1px solid #e5e7eb;font-size:16px;font-weight:bold">${escapeHtml(opts.brandTitle || opts.title)}</td></tr>
      <tr><td style="padding:24px 28px;font-size:14px;line-height:1.6">${opts.bodyHtml}</td></tr>
      ${
        sig.length
          ? `<tr><td style="padding:16px 28px 24px;border-top:1px solid #e5e7eb;font-size:12px;line-height:1.6;color:#6b7280">${sig.map((l, i) => (i === 0 ? `<b>${escapeHtml(l)}</b>` : escapeHtml(l))).join("<br>")}</td></tr>`
          : ""
      }
    </table>
  </td></tr></table>
</body>
</html>`;
}
