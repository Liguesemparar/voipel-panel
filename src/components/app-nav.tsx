"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { LayoutDashboard, Receipt, LogOut, RefreshCw, Settings, ShieldCheck, Users, Wallet, type LucideIcon } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { cn } from "@/lib/utils";

const ITEMS: { href: string; label: string; icon: LucideIcon; adminOnly?: boolean }[] = [
  { href: "/", label: "Início", icon: LayoutDashboard },
  { href: "/clients", label: "Clientes", icon: Users },
  { href: "/balances", label: "Saldos", icon: Wallet },
  { href: "/invoices", label: "Contas", icon: Receipt },
  { href: "/sync", label: "Sincronização", icon: RefreshCw },
  { href: "/settings", label: "Configurações", icon: Settings },
  { href: "/users", label: "Usuários", icon: ShieldCheck, adminOnly: true },
];

export function AppNav({ orientation = "vertical", isAdmin = false }: { orientation?: "vertical" | "horizontal"; isAdmin?: boolean }) {
  const pathname = usePathname();
  return (
    <nav className={cn("flex gap-1", orientation === "vertical" ? "flex-col" : "flex-row overflow-x-auto")} aria-label="Principal">
      {ITEMS.filter((i) => !i.adminOnly || isAdmin).map(({ href, label, icon: Icon }) => {
        const active = href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "group relative flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
              active
                ? "bg-sidebar-accent text-sidebar-accent-foreground"
                : "text-sidebar-foreground/75 hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground",
            )}
          >
            {active && orientation === "vertical" && (
              <span className="absolute inset-y-1.5 left-0 w-0.5 rounded-full bg-sidebar-primary" aria-hidden />
            )}
            <Icon className={cn("size-4 shrink-0", active ? "text-sidebar-primary" : "text-sidebar-foreground/60 group-hover:text-sidebar-primary")} aria-hidden />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}

export function SignOutButton({ email }: { email: string }) {
  const router = useRouter();
  async function onClick() {
    await authClient.signOut();
    router.push("/login");
    router.refresh();
  }
  return (
    <div className="flex items-center gap-2 rounded-lg border border-sidebar-border bg-sidebar-accent/30 p-2">
      <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-sidebar-primary/20 text-xs font-semibold uppercase text-sidebar-primary">
        {email.slice(0, 2)}
      </span>
      <span className="min-w-0 flex-1 truncate text-xs text-sidebar-foreground/80" title={email}>
        {email}
      </span>
      <button
        type="button"
        onClick={onClick}
        title="Sair"
        aria-label="Sair"
        className="rounded-md p-1.5 text-sidebar-foreground/70 transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
      >
        <LogOut className="size-4" />
      </button>
    </div>
  );
}
