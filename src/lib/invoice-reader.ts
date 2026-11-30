import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { cleanVat, toHalalas, type PurchaseFields } from "./purchase";

// Reads a supplier invoice (PDF or photo) with Claude and returns its fields.
// The app's import screen and the accuracy script (scripts/eval) both call
// readInvoice, so the score measures exactly what users get.
//
// Kept free of "server-only" so the script can run it; it is only ever
// imported by server code in the app.

export const READER_MODEL = "claude-opus-5-5";
/** USD per million tokens for READER_MODEL: input, output. */
export const READER_PRICE = { input: 4, output: 20 };

export const MEDIA_TYPES = ["application/pdf", "image/jpeg", "image/png", "image/webp", "image/gif"] as const;
export type MediaType = (typeof MEDIA_TYPES)[number];
export const MAX_BYTES = 10 * 1024 * 1024;

/** A file's real type from its first bytes; the file name and the browser's claim aren't trusted. */
export function sniffMediaType(b: Uint8Array): MediaType | null {
  const at = (i: number, ...v: number[]) => b.length >= i + v.length && v.every((x, j) => b[i + j] === x);
  if (at(0, 0x25, 0x50, 0x44, 0x46)) return "application/pdf";
  if (at(0, 0xff, 0xd8, 0xff)) return "image/jpeg";
  if (at(0, 0x89, 0x50, 0x4e, 0x47)) return "image/png";
  if (at(0, 0x47, 0x49, 0x46, 0x38)) return "image/gif";
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return "image/webp";
  return null;
}

const Fields = z.object({
  supplier_name_ar: z.string().nullable().describe("The supplier's (seller's) name in Arabic exactly as printed, or null if it isn't printed in Arabic."),
  supplier_name_en: z.string().nullable().describe("The supplier's (seller's) name in English or other Latin script exactly as printed, or null if it isn't printed that way."),
  supplier_vat_number: z.string().nullable().describe("The supplier's VAT registration number (الرقم الضريبي), digits only, or null."),
  invoice_number: z.string().nullable().describe("The invoice number as printed, or null."),
  issue_date: z.string().nullable().describe("The invoice's issue date as YYYY-MM-DD in the Gregorian calendar, or null."),
  subtotal: z.number().nullable().describe("Total excluding VAT, after any discount, in the invoice currency, as printed. Null if not printed."),
  vat: z.number().nullable().describe("Total VAT amount, as printed. Null if not printed."),
  total: z.number().nullable().describe("Total including VAT (the amount due), as printed. Null if not printed."),
  currency: z.string().nullable().describe("ISO currency code, e.g. SAR."),
});

const SYSTEM = `You read supplier invoices for a small business in Saudi Arabia so it can record its purchases and reclaim the VAT on them. Invoices may be in Arabic, English or both, printed or photographed.

Extract the fields of the invoice the business received. The business is the buyer; the supplier is the party that issued the invoice. Invoices usually print both parties' names and VAT numbers, so make sure each value comes from the supplier, not the buyer.

Copy what is printed; don't calculate. If the subtotal, VAT or total isn't printed, return null for it rather than working it out: the app checks the arithmetic itself, and a computed figure would hide a misread one. Write Arabic-Indic digits (٠-٩) as ASCII digits and leave out thousands separators. If the date is given in both Hijri and Gregorian, use the Gregorian one; if only Hijri, return null for the date. When the issue date and a supply or due date are both printed, use the issue date. Return null for anything that isn't on the page or that you can't read with confidence.`;

export type ReadResult =
  | { ok: true; fields: PurchaseFields; currency: string | null; model: string; usage: { input: number; output: number }; costUsd: number | null }
  | { ok: false; reason: "refused" | "unreadable" | "not_configured" | "failed"; detail?: string };

type Parse = (params: Parameters<Anthropic["beta"]["messages"]["parse"]>[0]) => ReturnType<Anthropic["beta"]["messages"]["parse"]>;

export const readerConfigured = () => !!process.env.ANTHROPIC_API_KEY;

let defaultClient: Anthropic | undefined;

export async function readInvoice(
  file: { bytes: Uint8Array; mediaType: MediaType },
  buyer: { name: string; vatNumber: string | null },
  opts: { parse?: Parse } = {},
): Promise<ReadResult> {
  let parse = opts.parse;
  if (!parse) {
    if (!readerConfigured()) return { ok: false, reason: "not_configured" };
    defaultClient ??= new Anthropic();
    const client = defaultClient;
    parse = (p) => client.beta.messages.parse(p);
  }
  const data = Buffer.from(file.bytes).toString("base64");
  const source: Anthropic.Beta.BetaContentBlockParam =
    file.mediaType === "application/pdf"
      ? { type: "document", source: { type: "base64", media_type: "application/pdf", data } }
      : { type: "image", source: { type: "base64", media_type: file.mediaType, data } };

  let res: Awaited<ReturnType<Parse>>;
  try {
    res = await parse({
      model: READER_MODEL,
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "medium", format: betaZodOutputFormat(Fields) },
      system: SYSTEM,
      messages: [
        {
          role: "user",
          content: [source, { type: "text", text: `The buyer is ${buyer.name}${buyer.vatNumber ? `, VAT number ${buyer.vatNumber}` : ""}. Read this supplier invoice.` }],
        },
      ],
    });
  } catch (e) {
    if (e instanceof Anthropic.APIError) return { ok: false, reason: "failed", detail: `${e.status ?? ""} ${e.message}`.trim() };
    throw e;
  }

  if (res.stop_reason === "refusal") return { ok: false, reason: "refused", detail: res.stop_details?.category ?? undefined };
  const out = res.parsed_output;
  if (!out) return { ok: false, reason: "unreadable", detail: res.stop_reason ?? undefined };

  const str = (v: string | null) => (v && v.trim() ? v.trim() : null);
  const date = str(out.issue_date);
  const usage = { input: res.usage.input_tokens + (res.usage.cache_read_input_tokens ?? 0) + (res.usage.cache_creation_input_tokens ?? 0), output: res.usage.output_tokens };
  return {
    ok: true,
    fields: {
      supplierNameAr: str(out.supplier_name_ar),
      supplierNameEn: str(out.supplier_name_en),
      supplierVat: cleanVat(out.supplier_vat_number),
      invoiceNumber: str(out.invoice_number),
      issueDate: date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null,
      subtotal: toHalalas(out.subtotal),
      vat: toHalalas(out.vat),
      total: toHalalas(out.total),
    },
    currency: str(out.currency)?.toUpperCase() ?? null,
    model: res.model,
    usage,
    costUsd: res.model === READER_MODEL ? (usage.input * READER_PRICE.input + usage.output * READER_PRICE.output) / 1e6 : null,
  };
}
