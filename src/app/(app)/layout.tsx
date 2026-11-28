import Link from "next/link";
import { requireUser } from "@/lib/auth-server";

const links = [
  { href: "/clients", label: "Clientes" },
  { href: "/reports", label: "Relatórios" },
  { href: "/sync", label: "Sincronização" },
];

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  return (
    <div className="min-h-screen">
      <header className="border-b">
        <nav className="mx-auto flex max-w-6xl items-center gap-6 px-4 py-3">
          <span className="font-semibold">Voipel</span>
          {links.map((l) => (
            <Link key={l.href} href={l.href} className="text-sm text-muted-foreground hover:text-foreground">
              {l.label}
            </Link>
          ))}
          <span className="ml-auto text-sm text-muted-foreground">{user.email}</span>
        </nav>
      </header>
      <main className="mx-auto max-w-6xl p-4">{children}</main>
    </div>
  );
}
