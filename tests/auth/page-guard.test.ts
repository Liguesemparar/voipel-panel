import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

function pages(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = path.join(dir, name);
    return statSync(p).isDirectory() ? pages(p) : name === "page.tsx" ? [p] : [];
  });
}

describe("autenticação por página", () => {
  const root = path.resolve(__dirname, "../../src/app/(app)");
  it.each(pages(root).map((p) => [path.relative(root, p), p]))(
    "%s chama requireUser() (o layout sozinho não protege requisições RSC diretas)",
    (_rel, file) => {
      expect(readFileSync(file as string, "utf8")).toMatch(/await require(User|Admin)\(\)/);
    },
  );

  const usersRoot = path.join(root, "users");
  const userPages = pages(usersRoot).map((p) => [path.relative(root, p), p]);
  it.each(userPages)("%s exige requireAdmin() (gestão de usuários é só para admin)", (_rel, file) => {
    expect(readFileSync(file as string, "utf8")).toMatch(/await requireAdmin\(\)/);
  });
});
