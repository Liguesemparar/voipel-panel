import { PhoneCall } from "lucide-react";
import { cn } from "@/lib/utils";

export function Brand({ className, inverted = false }: { className?: string; inverted?: boolean }) {
  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-sm">
        <PhoneCall className="size-4" aria-hidden />
      </span>
      <span className={cn("text-base font-semibold tracking-tight", inverted ? "text-sidebar-accent-foreground" : "text-foreground")}>
        Voipel
        <span className={cn("ml-1.5 font-normal", inverted ? "text-sidebar-foreground/60" : "text-muted-foreground")}>Painel</span>
      </span>
    </div>
  );
}
