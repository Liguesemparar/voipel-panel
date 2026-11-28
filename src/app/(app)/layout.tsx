import Link from "next/link";
import { AppNav, SignOutButton } from "@/components/app-nav";
import { Brand } from "@/components/brand";
import { requireUser } from "@/lib/auth-server";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  return (
    <div className="min-h-screen md:grid md:grid-cols-[15.5rem_1fr]">
      <aside className="sticky top-0 hidden h-screen flex-col gap-6 bg-sidebar p-4 text-sidebar-foreground md:flex">
        <Link href="/" aria-label="Início"><Brand inverted className="px-1 pt-1" /></Link>
        <div className="flex-1">
          <AppNav isAdmin={user.role === "admin"} />
        </div>
        <SignOutButton email={user.email} />
      </aside>

      <header className="flex items-center gap-4 overflow-x-auto bg-sidebar px-4 py-3 text-sidebar-foreground md:hidden">
        <Brand inverted />
        <AppNav orientation="horizontal" isAdmin={user.role === "admin"} />
      </header>

      <main className="min-w-0 p-5 md:p-10">
        <div className="mx-auto max-w-6xl">{children}</div>
      </main>
    </div>
  );
}
