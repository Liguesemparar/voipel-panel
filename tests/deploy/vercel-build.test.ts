import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * `vercel-build` aplica as migrations do banco ANTES do `next build`, mas só no deploy de produção:
 * um deploy de preview não pode alterar o banco de produção (a integração da Neon pode usar a mesma
 * `DATABASE_URL` nos previews). Estes testes executam o texto do script de verdade, trocando só os
 * dois comandos caros por marcadores.
 */
const pkg = JSON.parse(readFileSync(path.resolve(__dirname, "../../package.json"), "utf8")) as {
  scripts: Record<string, string>;
};
const script = pkg.scripts["vercel-build"];

const MIGRATE = "npm run db:migrate -- --skip-if-unavailable";
const BUILD = "next build";

function run(opts: { vercelEnv?: string; migrate?: string }) {
  const sh = script.replace(MIGRATE, opts.migrate ?? "echo MIGRATE").replace(BUILD, "echo BUILD");
  const env: NodeJS.ProcessEnv = { NODE_ENV: "test", PATH: process.env.PATH ?? "" };
  if (opts.vercelEnv !== undefined) env.VERCEL_ENV = opts.vercelEnv;
  const r = spawnSync("sh", ["-c", sh], { env, encoding: "utf8" });
  return { status: r.status, out: r.stdout.split("\n").filter(Boolean) };
}

describe("script vercel-build", () => {
  it("existe e chama a migration e o build", () => {
    expect(script).toBeTruthy();
    expect(script).toContain(MIGRATE);
    expect(script).toContain(BUILD);
  });

  it("em produção migra primeiro e depois faz o build", () => {
    const r = run({ vercelEnv: "production" });
    expect(r.status).toBe(0);
    expect(r.out).toEqual(["MIGRATE", "BUILD"]);
  });

  it.each(["preview", "development"])("em %s NÃO migra, só faz o build", (vercelEnv) => {
    const r = run({ vercelEnv });
    expect(r.status).toBe(0);
    expect(r.out).toEqual(["BUILD"]);
  });

  it("sem VERCEL_ENV (build local) NÃO migra", () => {
    const r = run({});
    expect(r.status).toBe(0);
    expect(r.out).toEqual(["BUILD"]);
  });

  it("o build de produção tolera banco INACESSÍVEL (quota, conexão), mas não migration que falha", () => {
    expect(script).toContain("--skip-if-unavailable");
  });

  it("se a migration falhar em produção, o build não acontece e o script falha", () => {
    const r = run({ vercelEnv: "production", migrate: "false" });
    expect(r.status).not.toBe(0);
    expect(r.out).not.toContain("BUILD");
  });
});
