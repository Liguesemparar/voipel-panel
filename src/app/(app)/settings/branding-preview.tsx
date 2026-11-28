/** Maquete HTML do cabeçalho e rodapé do PDF (aproximada; o botão "Pré-visualizar PDF" gera o real). */
export function BrandingPreview({
  title,
  headerText,
  footerText,
  showLogo,
}: {
  title: string;
  headerText: string;
  footerText: string;
  showLogo: boolean;
}) {
  const lines = (t: string) => t.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const header = lines(headerText);
  const footer = lines(footerText);
  return (
    <div className="relative mx-auto flex aspect-[1/1.414] w-full max-w-sm flex-col rounded-md bg-white p-5 text-[#111] shadow-md ring-1 ring-foreground/10">
      {(showLogo || title || header.length > 0) && (
        <div className="flex items-center justify-between gap-3 border-b-[1.5px] border-[#111] pb-2">
          {showLogo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src="/brand/liguesemparar-logo.png" alt="LigueSemParar" className="h-5 w-auto" />
          ) : (
            <span />
          )}
          <div className="min-w-0 flex-1 text-right">
            {title && <p className="truncate text-[10px] font-semibold">{title}</p>}
            {header.map((l, i) => (
              <p key={i} className="truncate text-[7px] text-[#555]">{l}</p>
            ))}
          </div>
        </div>
      )}
      <div className="mt-3 space-y-1">
        <p className="text-[11px] font-medium">Cliente de Exemplo</p>
        <p className="text-[7px] text-[#555]">Extrato de utilização — período de 01/10/2026 a 31/10/2026</p>
        <div className="mt-3 space-y-1.5">
          {[100, 92, 96, 70, 88, 64].map((w, i) => (
            <div key={i} className="h-1.5 rounded-sm bg-[#e6e9ef]" style={{ width: `${w}%` }} />
          ))}
        </div>
      </div>
      <div className="absolute inset-x-5 bottom-4 border-t border-[#ccc] pt-1 text-[6.5px] text-[#777]">
        {footer.map((l, i) => (
          <p key={i} className="truncate">{l}</p>
        ))}
        <p className="text-right">Página 1 de 3</p>
      </div>
    </div>
  );
}
