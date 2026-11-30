import { isVatNumber } from "./zatca";

// A supplier invoice as Khatm records it, and the checks Khatm runs on it
// itself. The model reads the page; these checks don't trust what it read.

/** The fields read from a supplier invoice. Money is in halalas. */
export type PurchaseFields = {
  supplierNameAr: string | null;
  supplierNameEn: string | null;
  supplierVat: string | null;
  invoiceNumber: string | null;
  issueDate: string | null;
  subtotal: number | null;
  vat: number | null;
  total: number | null;
};

export const PURCHASE_FIELDS = ["supplierNameAr", "supplierNameEn", "supplierVat", "invoiceNumber", "issueDate", "subtotal", "vat", "total"] as const satisfies readonly (keyof PurchaseFields)[];
export type PurchaseField = (typeof PURCHASE_FIELDS)[number];

/**
 * Something on the invoice that doesn't add up or is missing. The review
 * screen shows each one next to its field.
 */
export type Flag =
  | "no_supplier"
  | "no_date"
  | "no_amounts"
  | "vat_number" // not 15 digits starting and ending with 3
  | "own_vat_number" // the supplier VAT number is the buyer's own
  | "sum" // subtotal + VAT ≠ total
  | "rate" // VAT isn't 15% of the subtotal
  | "future_date"
  | "old_date" // more than a year before today
  | "duplicate"; // same supplier and invoice number already recorded

const ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";
const EASTERN_DIGITS = "۰۱۲۳۴۵۶۷۸۹";

/** Turns Arabic-Indic and Persian digits into ASCII ones. */
export const asciiDigits = (v: string) => v.replace(/[٠-٩]/g, (d) => String(ARABIC_DIGITS.indexOf(d))).replace(/[۰-۹]/g, (d) => String(EASTERN_DIGITS.indexOf(d)));

/** A VAT number as Khatm stores it: digits only. */
export const cleanVat = (v: string | null) => (v ? asciiDigits(v).replace(/\D/g, "") || null : null);

/** SAR as a decimal number (what the model returns) to halalas. */
export const toHalalas = (sar: number | null) => (sar === null || !Number.isFinite(sar) ? null : Math.round(sar * 100));

/** How far apart two amounts may be and still agree: a halala either way for rounding. */
const TOLERANCE = 1;

export function checkPurchase(p: PurchaseFields, ctx: { today: string; ownVat: string | null; duplicate?: boolean }): Flag[] {
  const flags: Flag[] = [];
  if (!p.supplierNameAr && !p.supplierNameEn) flags.push("no_supplier");
  if (!p.issueDate) flags.push("no_date");
  if (p.total === null || (p.subtotal === null && p.vat === null)) flags.push("no_amounts");
  if (p.supplierVat && !isVatNumber(p.supplierVat)) flags.push("vat_number");
  if (p.supplierVat && ctx.ownVat && p.supplierVat === ctx.ownVat) flags.push("own_vat_number");
  if (p.subtotal !== null && p.vat !== null && p.total !== null && Math.abs(p.subtotal + p.vat - p.total) > TOLERANCE) flags.push("sum");
  if (p.subtotal !== null && p.vat !== null && p.vat > 0 && Math.abs(Math.round(p.subtotal * 0.15) - p.vat) > TOLERANCE) flags.push("rate");
  if (p.issueDate && p.issueDate > ctx.today) flags.push("future_date");
  if (p.issueDate && p.issueDate < `${Number(ctx.today.slice(0, 4)) - 1}${ctx.today.slice(4)}`) flags.push("old_date");
  if (ctx.duplicate) flags.push("duplicate");
  return flags;
}

/** Which field each flag points at, so the review screen can mark it. */
export const FLAG_FIELD: Record<Flag, PurchaseField | null> = {
  no_supplier: "supplierNameEn",
  no_date: "issueDate",
  no_amounts: "total",
  vat_number: "supplierVat",
  own_vat_number: "supplierVat",
  sum: "total",
  rate: "vat",
  future_date: "issueDate",
  old_date: "issueDate",
  duplicate: "invoiceNumber",
};

/* --------------------------- comparing --------------------------- */

const normText = (v: string) =>
  asciiDigits(v)
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[ً-ْـ]/g, "") // Arabic diacritics and tatweel
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/[.,،:;'"()\-_/]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/**
 * Whether a read value matches the right one. Names ignore case, punctuation,
 * spacing and Arabic letter variants; invoice numbers ignore spacing and case;
 * VAT numbers compare digits; amounts and dates must be exact.
 */
export function sameValue(field: PurchaseField, got: string | number | null, want: string | number | null): boolean {
  if (want === null || want === undefined) return got === null || got === undefined || got === "";
  if (got === null || got === undefined) return false;
  switch (field) {
    case "supplierNameAr":
    case "supplierNameEn":
      return normText(String(got)) === normText(String(want));
    case "invoiceNumber":
      return asciiDigits(String(got)).replace(/\s+/g, "").toLowerCase() === asciiDigits(String(want)).replace(/\s+/g, "").toLowerCase();
    case "supplierVat":
      return cleanVat(String(got)) === cleanVat(String(want));
    default:
      return got === want;
  }
}

/** The fields a person changed between what was read and what they saved. */
export function changedFields(read: PurchaseFields, saved: PurchaseFields): PurchaseField[] {
  return PURCHASE_FIELDS.filter((f) => !sameValue(f, saved[f], read[f]) || !sameValue(f, read[f], saved[f]));
}
