// Supplier invoices: Khatm's own checks, the reader's handling of what the
// model returns (with a stand-in for the API), saving, and the VAT return.
import { beforeAll, describe, expect, it } from "vitest";
import { getConnection, type Connection } from "@/db";
import { readInvoice, sniffMediaType } from "@/lib/invoice-reader";
import { changedFields, checkPurchase, cleanVat, sameValue, toHalalas, type PurchaseFields } from "@/lib/purchase";
import { isVatNumber } from "@/lib/zatca";
import { createDemoAccount } from "@/server/demo";
import { inputVat, purchasesOf, reviewFlags, savePurchase } from "@/server/purchases";
import { makeCases } from "../scripts/eval/cases";

const good: PurchaseFields = {
  supplierNameAr: "شركة الواحة للأدوات المكتبية",
  supplierNameEn: "Al Waha Office Supplies Co.",
  supplierVat: "300000000000003",
  invoiceNumber: "INV-2026-0042",
  issueDate: "2026-10-12",
  subtotal: 100_000,
  vat: 15_000,
  total: 115_000,
};
const ctx = { today: "2026-11-30", ownVat: "310298765400003" };

describe("checks on a read invoice", () => {
  it("passes an invoice that adds up", () => {
    expect(checkPurchase(good, ctx)).toEqual([]);
  });

  it("catches totals that don't add up and VAT that isn't 15%", () => {
    expect(checkPurchase({ ...good, total: 116_000 }, ctx)).toEqual(["sum"]);
    expect(checkPurchase({ ...good, vat: 1_500, total: 101_500 }, ctx)).toEqual(["rate"]);
    // A halala of rounding either way is fine.
    expect(checkPurchase({ ...good, vat: 15_001, total: 115_001 }, ctx)).toEqual([]);
  });

  it("catches the buyer's own VAT number and malformed ones", () => {
    expect(checkPurchase({ ...good, supplierVat: ctx.ownVat }, ctx)).toEqual(["own_vat_number"]);
    expect(checkPurchase({ ...good, supplierVat: "30000000000000" }, ctx)).toEqual(["vat_number"]);
  });

  it("catches missing fields and odd dates", () => {
    expect(checkPurchase({ ...good, supplierNameAr: null, supplierNameEn: null, issueDate: null }, ctx)).toEqual(["no_supplier", "no_date"]);
    expect(checkPurchase({ ...good, issueDate: "2026-12-05" }, ctx)).toEqual(["future_date"]);
    expect(checkPurchase({ ...good, issueDate: "2025-10-01" }, ctx)).toEqual(["old_date"]);
    expect(checkPurchase({ ...good, subtotal: null, vat: null }, ctx)).toEqual(["no_amounts"]);
  });
});

describe("comparing values", () => {
  it("normalises names, digits and VAT numbers, but not amounts", () => {
    expect(sameValue("supplierNameEn", "AL WAHA office supplies co", "Al Waha Office Supplies Co.")).toBe(true);
    expect(sameValue("supplierNameAr", "شركه الواحه للادوات المكتبيه", "شركة الواحة للأدوات المكتبية")).toBe(true);
    expect(sameValue("supplierVat", "300 000 000 000 003", "300000000000003")).toBe(true);
    expect(sameValue("invoiceNumber", "inv-2026-0042", "INV-2026-0042")).toBe(true);
    expect(sameValue("invoiceNumber", "٤٢", "42")).toBe(true);
    expect(sameValue("total", 115_000, 115_001)).toBe(false);
    expect(sameValue("supplierNameAr", null, null)).toBe(true);
    expect(sameValue("supplierNameAr", "x", null)).toBe(false);
  });

  it("lists the fields a person changed in review", () => {
    expect(changedFields(good, { ...good, supplierVat: "300 000 000 000 003" })).toEqual([]);
    expect(changedFields(good, { ...good, total: 116_000, invoiceNumber: null })).toEqual(["invoiceNumber", "total"]);
  });

  it("converts amounts and VAT numbers", () => {
    expect(toHalalas(1150.1)).toBe(115_010);
    expect(toHalalas(0.29)).toBe(29);
    expect(cleanVat("٣٠٠ ٠٠٠ ٠٠٠ ٠٠٠ ٠٠٣")).toBe("300000000000003");
  });
});

describe("reading an invoice", () => {
  const file = { bytes: new Uint8Array([0x25, 0x50, 0x44, 0x46]), mediaType: "application/pdf" as const };
  const buyer = { name: "Naqsh Design Studio", vatNumber: ctx.ownVat };
  const answer = (over: Record<string, unknown>) => ({
    model: "claude-opus-5-5",
    stop_reason: "end_turn",
    stop_details: null,
    usage: { input_tokens: 2000, output_tokens: 300, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
    parsed_output: null,
    ...over,
  });
  const reply = (over: Record<string, unknown>) => (async () => answer(over)) as never;

  it("turns the model's answer into Khatm's fields", async () => {
    let sent: { messages: { content: { type: string; text?: string }[] }[] } | undefined;
    const parse = (async (p: never) => {
      sent = p;
      return answer({
        parsed_output: {
          supplier_name_ar: " مؤسسة قمر ",
          supplier_name_en: "",
          supplier_vat_number: "300 000 000 000 003",
          invoice_number: "F123",
          issue_date: "2026-10-12",
          subtotal: 1000,
          vat: 150,
          total: 1150,
          currency: "sar",
        },
      });
    }) as never;
    const res = await readInvoice(file, buyer, { parse });
    expect(res).toMatchObject({
      ok: true,
      fields: { supplierNameAr: "مؤسسة قمر", supplierNameEn: null, supplierVat: "300000000000003", subtotal: 100_000, vat: 15_000, total: 115_000 },
      currency: "SAR",
      costUsd: (2000 * 4 + 300 * 20) / 1e6,
    });
    // The buyer is named so the model can tell the two VAT numbers apart.
    expect(sent!.messages[0].content[0].type).toBe("document");
    expect(sent!.messages[0].content[1].text).toContain(ctx.ownVat);
  });

  it("drops a date that isn't YYYY-MM-DD", async () => {
    const res = await readInvoice(file, buyer, { parse: reply({ parsed_output: { supplier_name_ar: null, supplier_name_en: "X", supplier_vat_number: null, invoice_number: null, issue_date: "12/10/2026", subtotal: null, vat: null, total: 10, currency: null } }) });
    expect(res.ok && res.fields.issueDate).toBeNull();
  });

  it("reports a refusal and an empty answer instead of inventing fields", async () => {
    expect(await readInvoice(file, buyer, { parse: reply({ stop_reason: "refusal", stop_details: { type: "refusal", category: null } }) })).toMatchObject({ ok: false, reason: "refused" });
    expect(await readInvoice(file, buyer, { parse: reply({ stop_reason: "max_tokens" }) })).toMatchObject({ ok: false, reason: "unreadable" });
  });

  it("goes by a file's first bytes, not its name or claimed type", () => {
    expect(sniffMediaType(new TextEncoder().encode("hello, not a pdf"))).toBeNull();
    expect(sniffMediaType(new TextEncoder().encode("%PDF-1.7"))).toBe("application/pdf");
    expect(sniffMediaType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(sniffMediaType(new Uint8Array([0x25]))).toBeNull();
  });

  it("says when no API key is set", async () => {
    const key = process.env.ANTHROPIC_API_KEY;
    delete process.env.ANTHROPIC_API_KEY;
    expect(await readInvoice(file, buyer)).toEqual({ ok: false, reason: "not_configured" });
    if (key) process.env.ANTHROPIC_API_KEY = key;
  });
});

describe("the generated test set", () => {
  const cases = makeCases(50);

  it("is the same every time", () => {
    expect(makeCases(50).map((c) => c.html)).toEqual(cases.map((c) => c.html));
  });

  it("has answers that pass Khatm's own checks", () => {
    for (const c of cases) {
      expect(isVatNumber(c.truth.supplierVat!)).toBe(true);
      expect(checkPurchase(c.truth, { today: "2026-12-31", ownVat: "310298765400003" })).toEqual([]);
    }
  });

  it("covers every layout and both formats, with discounts", () => {
    expect(new Set(cases.map((c) => c.layout))).toEqual(new Set(["bilingual", "english", "arabic", "receipt"]));
    expect(new Set(cases.map((c) => c.format))).toEqual(new Set(["pdf", "photo"]));
    expect(cases.some((c) => c.html.includes("(") && /Discount|الخصم/.test(c.html))).toBe(true);
  });
});

describe("saving purchases", () => {
  let conn: Connection;
  let business: Awaited<ReturnType<typeof createDemoAccount>>["business"];
  beforeAll(async () => {
    conn = await getConnection();
    ({ business } = await createDemoAccount(conn.db, { expiresAt: new Date(Date.now() + 3600_000) }));
  });

  it("accepts a VAT number typed with spaces or Arabic digits while reviewing", async () => {
    expect(await reviewFlags(conn.db, business, { ...good, invoiceNumber: "NEW-1", supplierVat: "٣٠٠ ٠٠٠ ٠٠٠ ٠٠٠ ٠٠٣" }, ctx.today)).toEqual([]);
  });

  it("refuses figures that don't add up or a bad VAT number", async () => {
    const res = await savePurchase(conn.db, business, { ...good, total: 999 }, { today: ctx.today, source: "manual" });
    expect(res).toEqual({ ok: false, errors: { total: "sum" } });
    const res2 = await savePurchase(conn.db, business, { ...good, supplierVat: "123" }, { today: ctx.today, source: "manual" });
    expect(res2).toEqual({ ok: false, errors: { supplierVat: "vat" } });
  });

  it("records what was corrected in review, flags duplicates, and feeds the VAT return", async () => {
    const read = { ...good, total: 115_900 };
    const first = await savePurchase(conn.db, business, good, { today: ctx.today, source: "import", read, model: "claude-opus-5-5", fileName: "a.pdf" });
    expect(first.ok).toBe(true);
    const again = await savePurchase(conn.db, business, good, { today: ctx.today, source: "manual" });
    expect(again.ok).toBe(true);
    const list = await purchasesOf(conn.db, business.id);
    const imported = list.find((p) => p.source === "import")!;
    expect(imported.corrected).toEqual(["total"]);
    expect(list.find((p) => p.source === "manual")!.flags).toContain("duplicate");

    expect(await inputVat(conn.db, business.id, "2026-10-01", "2026-12-31")).toEqual({ net: 200_000, vat: 30_000, count: 2 });
    expect(await inputVat(conn.db, business.id, "2026-07-01", "2026-09-30")).toEqual({ net: 0, vat: 0, count: 0 });
  });
});
