import Link from "next/link";
import { cn } from "@/lib/utils";

const TABS = [
  { key: "xdr", label: "XDR", href: (id: string) => `/clients/${id}` },
  { key: "invoices", label: "Contas", href: (id: string) => `/clients/${id}/invoices` },
] as const;

export function ClientTabs({ clientId, active }: { clientId: string; active: "xdr" | "invoices" }) {
  return (
    <nav className="mb-6 flex gap-1 border-b" aria-label="Seções do cliente">
      {TABS.map((t) => (
        <Link
          key={t.key}
          href={t.href(clientId)}
          aria-current={active === t.key ? "page" : undefined}
          className={cn(
            "-mb-px border-b-2 px-4 py-2 text-sm font-medium transition-colors",
            active === t.key ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
          )}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
