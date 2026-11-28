import { after } from "next/server";

/** Executa trabalho depois de enviar a resposta (a função continua viva até `maxDuration`). */
export function runInBackground(fn: () => Promise<unknown>): void {
  after(async () => {
    try {
      await fn();
    } catch (err) {
      console.error("[background] falha:", err instanceof Error ? err.message : err);
    }
  });
}
