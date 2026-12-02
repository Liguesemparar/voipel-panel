import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { InlineCodeText } from "@/components/inline-code-text";

const html = (text: string) => renderToStaticMarkup(<InlineCodeText text={text} />);

describe("InlineCodeText", () => {
  it("o que está entre crases vira <code>", () => {
    const out = html("Use `exhausted` para decidir");
    expect(out).toContain("Use ");
    expect(out).toMatch(/<code[^>]*>exhausted<\/code>/);
    expect(out).toContain(" para decidir");
    expect(out).not.toContain("`");
  });

  it("vários trechos de código no mesmo texto", () => {
    const out = html("`a` e `b`");
    expect(out.match(/<code/g)).toHaveLength(2);
  });

  it("sem crases é só texto", () => {
    expect(html("texto simples")).not.toContain("<code");
  });

  it("escapa HTML (texto da documentação nunca vira marcação)", () => {
    expect(html("`<script>x</script>`")).not.toContain("<script>");
  });
});
