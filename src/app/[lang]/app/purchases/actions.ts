"use server";

import { refresh } from "next/cache";
import { getConnection } from "@/db";
import { todayIn } from "@/lib/dates";
import { MAX_BYTES, readInvoice, sniffMediaType } from "@/lib/invoice-reader";
import type { Flag, PurchaseFields } from "@/lib/purchase";
import { allowAttempt, clientIpHash, currentAccount } from "@/server/auth";
import { deletePurchase, reviewFlags, savePurchase, type PurchaseResult } from "@/server/purchases";

async function ctx() {
  const conn = await getConnection();
  const account = await currentAccount(conn);
  if (!account) throw new Error("signed out");
  return { conn, db: conn.db, account, business: account.business, today: todayIn(account.business.timezone) };
}

export type ReadOutcome =
  | { ok: true; fields: PurchaseFields; flags: Flag[]; model: string; currency: string | null; fileName: string }
  | { ok: false; error: "no_file" | "too_large" | "file_type" | "rate" | "not_configured" | "refused" | "unreadable" | "failed" };

/** Reads an uploaded supplier invoice. Nothing is saved until the person reviews it. */
export async function readPurchaseAction(form: FormData): Promise<ReadOutcome> {
  const { conn, db, account, business, today } = await ctx();
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: "no_file" };
  if (file.size > MAX_BYTES) return { ok: false, error: "too_large" };
  const bytes = new Uint8Array(await file.arrayBuffer());
  const mediaType = sniffMediaType(bytes);
  if (!mediaType) return { ok: false, error: "file_type" };

  // Each read costs money, so cap it: tighter for the public demo, and per visitor as well as per business.
  const demo = account.user.isDemo;
  const okBusiness = await allowAttempt(conn, `read:${business.id}`, demo ? 5 : 60, 86_400);
  const okVisitor = okBusiness && (await allowAttempt(conn, `read-ip:${await clientIpHash()}`, demo ? 10 : 120, 86_400));
  if (!okBusiness || !okVisitor) return { ok: false, error: "rate" };

  const res = await readInvoice({ bytes, mediaType }, { name: business.nameEn || business.nameAr, vatNumber: business.vatNumber });
  if (!res.ok) {
    if (res.reason === "failed") console.warn("[purchases] read failed:", res.detail);
    return { ok: false, error: res.reason };
  }
  return { ok: true, fields: res.fields, flags: await reviewFlags(db, business, res.fields, today), model: res.model, currency: res.currency, fileName: file.name };
}

/** Re-runs the checks as the person edits, so warnings clear when they fix a field. */
export async function checkPurchaseAction(fields: PurchaseFields): Promise<Flag[]> {
  const { db, business, today } = await ctx();
  return reviewFlags(db, business, fields, today);
}

export async function savePurchaseAction(fields: PurchaseFields, meta: { fileName: string | null; model: string | null; read: PurchaseFields | null }): Promise<PurchaseResult> {
  const { db, business, today } = await ctx();
  const res = await savePurchase(db, business, fields, { today, source: meta.read ? "import" : "manual", fileName: meta.fileName, model: meta.model, read: meta.read });
  if (res.ok) refresh();
  return res;
}

export async function deletePurchaseAction(id: string) {
  const { db, business } = await ctx();
  await deletePurchase(db, business.id, id);
  refresh();
}
