import { describe, expect, it } from "vitest";
import { classifyXdr } from "@/lib/portaone/classify";
import * as f from "../fixtures/xdrs";

describe("classifyXdr", () => {
  it.each([
    ["chamada efetuada fixo", f.outFixed, "call_out"],
    ["chamada efetuada celular", f.outCell, "call_out"],
    ["perna do DID (bit 8)", f.didLegIn8, "call_in"],
    ["perna do DID (bit 12)", f.didLegIn12, "call_in"],
    ["DID portado", f.didPortIn, "call_in"],
    ["VOIP_TO_VOIP é interna", f.voipToVoip, "call_internal"],
    ["entrante sem DID_ mas bit 8", f.inBitFlags8NoDid, "call_in"],
    ["cobrança manual", f.manualCharge, "adjustment"],
    ["crédito manual", f.manualCredit, "credit"],
    ["outro serviço", f.otherService, "other"],
  ] as const)("%s", (_name, xdr, kind) => {
    expect(classifyXdr(xdr)).toBe(kind);
  });
});
