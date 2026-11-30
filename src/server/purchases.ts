import "server-only";
import { and, desc, eq, sql } from "drizzle-orm";
import * as s from "@/db/schema";
import { rowsOf, type Q } from "@/db/tx";
import { newId } from "@/lib/id";
import { changedFields, checkPurchase, cleanVat, type Flag, type PurchaseFields } from "@/lib/purchase";

// Supplier invoices the business has recorded, imported or typed in.

export type PurchaseIn = PurchaseFields;
export type PurchaseResult = { ok: true; id: string } | { ok: false; errors: Record<string, string> };

const text = (v: unknown, max: number) => {
  const x = typeof v === "string" ? v.trim().slice(0, max) : "";
  return x || null;
};
const amount = (v: unknown) => (typeof v === "number" && Number.isInteger(v) && v >= 0 && v < 1e12 ? v : null);

/** Whether this supplier's invoice number is already recorded. */
export async function isDuplicate(db: Q, businessId: string, p: Pick<PurchaseFields, "supplierVat" | "supplierNameAr" | "supplierNameEn" | "invoiceNumber">, exceptId?: string) {
  if (!p.invoiceNumber) return false;
  const supplier = p.supplierVat
    ? sql`supplier_vat = ${p.supplierVat}`
    : sql`(lower(coalesce(supplier_name_en, '')) = lower(${p.supplierNameEn ?? ""}) AND coalesce(supplier_name_ar, '') = ${p.supplierNameAr ?? ""})`;
  const [row] = rowsOf<{ id: string }>(
    await db.execute(sql`
      SELECT id FROM khatm.purchases
      WHERE business_id = ${businessId} AND lower(invoice_number) = lower(${p.invoiceNumber}) AND ${supplier}
        ${exceptId ? sql`AND id <> ${exceptId}` : sql``}
      LIMIT 1`),
  );
  return !!row;
}

/** The checks for the review screen: the pure ones plus the duplicate lookup. */
export async function reviewFlags(db: Q, business: s.Business, input: PurchaseFields, today: string): Promise<Flag[]> {
  // Typed VAT numbers may have spaces or Arabic digits; saving cleans them the same way.
  const p = { ...input, supplierVat: cleanVat(input.supplierVat) };
  return checkPurchase(p, { today, ownVat: business.vatNumber, duplicate: await isDuplicate(db, business.id, p) });
}

/**
 * Saves a purchase after the person has reviewed it. `read` is what the
 * model returned for an import, so the record keeps which fields were changed.
 */
export async function savePurchase(
  db: Q,
  business: s.Business,
  input: PurchaseIn,
  meta: { today: string; source: "import" | "manual"; fileName?: string | null; model?: string | null; read?: PurchaseFields | null },
): Promise<PurchaseResult> {
  const p: PurchaseFields = {
    supplierNameAr: text(input.supplierNameAr, 160),
    supplierNameEn: text(input.supplierNameEn, 160),
    supplierVat: cleanVat(text(input.supplierVat, 40)),
    invoiceNumber: text(input.invoiceNumber, 60),
    issueDate: typeof input.issueDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(input.issueDate) ? input.issueDate : null,
    subtotal: amount(input.subtotal),
    vat: amount(input.vat),
    total: amount(input.total),
  };
  const errors: Record<string, string> = {};
  if (!p.supplierNameAr && !p.supplierNameEn) errors.supplierNameEn = "required";
  if (!p.issueDate) errors.issueDate = "required";
  if (p.total === null) errors.total = "required";
  if (p.subtotal === null) errors.subtotal = "required";
  if (p.vat === null) errors.vat = "required";
  // Saving needs figures that agree; the other checks are warnings the person may accept.
  const flags = checkPurchase(p, { today: meta.today, ownVat: business.vatNumber });
  if (flags.includes("vat_number")) errors.supplierVat = "vat";
  if (flags.includes("sum") && !errors.total) errors.total = "sum";
  if (Object.keys(errors).length) return { ok: false, errors };
  if (await isDuplicate(db, business.id, p)) flags.push("duplicate");

  const id = newId("pur");
  await db.insert(s.purchases).values({
    id,
    businessId: business.id,
    supplierNameAr: p.supplierNameAr,
    supplierNameEn: p.supplierNameEn,
    supplierVat: p.supplierVat,
    invoiceNumber: p.invoiceNumber,
    issueDate: p.issueDate!,
    subtotal: p.subtotal!,
    vat: p.vat!,
    total: p.total!,
    source: meta.source,
    fileName: meta.fileName ? meta.fileName.slice(0, 200) : null,
    model: meta.model ?? null,
    flags,
    corrected: meta.read ? changedFields(meta.read, p) : [],
  });
  return { ok: true, id };
}

export async function deletePurchase(db: Q, businessId: string, id: string) {
  await db.delete(s.purchases).where(and(eq(s.purchases.id, id), eq(s.purchases.businessId, businessId)));
}

export async function purchasesOf(db: Q, businessId: string, limit = 500) {
  return db.select().from(s.purchases).where(eq(s.purchases.businessId, businessId)).orderBy(desc(s.purchases.issueDate), desc(s.purchases.createdAt)).limit(limit);
}

/** The purchases side of a VAT return: VAT paid to suppliers in the period. */
export async function inputVat(db: Q, businessId: string, start: string, end: string) {
  const [r] = rowsOf<{ net: number; vat: number; n: number }>(
    await db.execute(sql`
      SELECT coalesce(sum(subtotal), 0)::int AS net, coalesce(sum(vat), 0)::int AS vat, count(*)::int AS n
      FROM khatm.purchases WHERE business_id = ${businessId} AND issue_date BETWEEN ${start} AND ${end}`),
  );
  return { net: r?.net ?? 0, vat: r?.vat ?? 0, count: r?.n ?? 0 };
}
