import { spawnSync } from "node:child_process";
import path from "node:path";
import { describe, expect, it } from "vitest";

/** Roda o scripts/migrate.ts de verdade contra um banco que não existe (porta fechada). */
function run(args: string[]) {
  const r = spawnSync("npx", ["tsx", "scripts/migrate.ts", ...args], {
    cwd: path.resolve(__dirname, "../.."),
    env: { NODE_ENV: "test", PATH: process.env.PATH ?? "", HOME: process.env.HOME ?? "", DATABASE_URL: "postgres://u:p@127.0.0.1:1/db" },
    encoding: "utf8",
    timeout: 60_000,
  });
  return { status: r.status, out: `${r.stdout}${r.stderr}` };
}

describe("scripts/migrate.ts com o banco inacessível", () => {
  it("sem a opção, falha (migração manual precisa avisar)", () => {
    expect(run([]).status).not.toBe(0);
  });

  it("com --skip-if-unavailable, avisa e sai com sucesso (o deploy segue)", () => {
    const r = run(["--skip-if-unavailable"]);
    expect(r.status).toBe(0);
    expect(r.out).toMatch(/migrations NÃO foram aplicadas/i);
  });
});
