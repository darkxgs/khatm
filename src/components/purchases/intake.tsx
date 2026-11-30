"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { checkPurchaseAction, readPurchaseAction, savePurchaseAction } from "@/app/[lang]/app/purchases/actions";
import { parseSar, sar } from "@/lib/amounts";
import { dict } from "@/lib/i18n";
import { FLAG_FIELD, type Flag, type PurchaseField, type PurchaseFields } from "@/lib/purchase";
import type { Lang } from "@/lib/types";
import { buttonClass, cn, Field, Icon, inputClass, Spinner } from "../ui";

type Form = Record<PurchaseField, string>;
const AMOUNTS = ["subtotal", "vat", "total"] as const;

const toForm = (f: PurchaseFields | null): Form => ({
  supplierNameAr: f?.supplierNameAr ?? "",
  supplierNameEn: f?.supplierNameEn ?? "",
  supplierVat: f?.supplierVat ?? "",
  invoiceNumber: f?.invoiceNumber ?? "",
  issueDate: f?.issueDate ?? "",
  subtotal: f?.subtotal != null ? sar(f.subtotal) : "",
  vat: f?.vat != null ? sar(f.vat) : "",
  total: f?.total != null ? sar(f.total) : "",
});

const fromForm = (f: Form): PurchaseFields => ({
  supplierNameAr: f.supplierNameAr.trim() || null,
  supplierNameEn: f.supplierNameEn.trim() || null,
  supplierVat: f.supplierVat.trim() || null,
  invoiceNumber: f.invoiceNumber.trim() || null,
  issueDate: f.issueDate || null,
  subtotal: parseSar(f.subtotal),
  vat: parseSar(f.vat),
  total: parseSar(f.total),
});

type Imported = { read: PurchaseFields; model: string; fileName: string; currency: string | null; url: string; pdf: boolean };

/**
 * Adding a supplier invoice: pick a file, Claude reads it, the person checks
 * each field against the page beside it, then saves. Or skip the file and type.
 */
export function PurchaseIntake({ lang, manual, canImport }: { lang: Lang; manual: boolean; canImport: boolean }) {
  const t = dict(lang);
  const P = t.purchases;
  const router = useRouter();
  const [stage, setStage] = useState<"pick" | "reading" | "review">(manual || !canImport ? "review" : "pick");
  const [imported, setImported] = useState<Imported | null>(null);
  const [form, setForm] = useState<Form>(toForm(null));
  const [flags, setFlags] = useState<Flag[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [readError, setReadError] = useState<string | null>(null);
  const [saving, startSave] = useTransition();
  const fileInput = useRef<HTMLInputElement>(null);
  const checkTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Revoke the preview's object URL when it's replaced or the page goes away.
  useEffect(() => () => void (imported && URL.revokeObjectURL(imported.url)), [imported]);

  async function read(file: File) {
    setReadError(null);
    setStage("reading");
    const url = URL.createObjectURL(file);
    const body = new FormData();
    body.set("file", file);
    const res = await readPurchaseAction(body).catch(() => ({ ok: false as const, error: "failed" as const }));
    if (!res.ok) {
      URL.revokeObjectURL(url);
      setReadError(P.errors[res.error] ?? t.common.tryAgain);
      setStage("pick");
      return;
    }
    setImported({ read: res.fields, model: res.model, fileName: res.fileName, currency: res.currency, url, pdf: file.type === "application/pdf" || /\.pdf$/i.test(file.name) });
    setForm(toForm(res.fields));
    setFlags(res.flags);
    setErrors({});
    setStage("review");
  }

  function edit(field: PurchaseField, value: string) {
    const next = { ...form, [field]: value };
    setForm(next);
    setErrors((e) => {
      const rest = { ...e };
      delete rest[field];
      return rest;
    });
    if (checkTimer.current) clearTimeout(checkTimer.current);
    checkTimer.current = setTimeout(() => {
      checkPurchaseAction(fromForm(next))
        .then(setFlags)
        .catch(() => {});
    }, 400);
  }

  function save() {
    startSave(async () => {
      const res = await savePurchaseAction(fromForm(form), { fileName: imported?.fileName ?? null, model: imported?.model ?? null, read: imported?.read ?? null });
      if (!res.ok) return setErrors(res.errors);
      router.push(`/${lang}/app/purchases`);
    });
  }

  if (stage !== "review") {
    return (
      <div className="mx-auto mt-6 max-w-[560px]">
        <input
          ref={fileInput}
          type="file"
          accept="application/pdf,image/jpeg,image/png,image/webp"
          className="sr-only"
          tabIndex={-1}
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) void read(f);
          }}
        />
        <button
          type="button"
          disabled={stage === "reading"}
          onClick={() => fileInput.current?.click()}
          className="grid w-full place-items-center gap-2 rounded-panel border-2 border-dashed border-faint bg-paper px-6 py-14 text-center hover:border-seal hover:bg-seal-soft/40 disabled:cursor-wait"
        >
          {stage === "reading" ? (
            <>
              <Spinner className="size-7 text-seal" />
              <span className="text-[16px] font-bold text-ink" role="status">
                {P.reading}
              </span>
              <span className="text-[14px] text-muted">{P.readingHint}</span>
            </>
          ) : (
            <>
              <Icon.purchases size={30} className="text-seal" />
              <span className="text-[16px] font-bold text-ink">{P.drop}</span>
              <span className="text-[14px] text-muted">{P.dropHint}</span>
            </>
          )}
        </button>
        {readError ? (
          <p role="alert" className="mt-4 rounded-control bg-late-soft px-4 py-3 text-[14.5px] text-late">
            {readError}
          </p>
        ) : null}
        <button type="button" onClick={() => setStage("review")} className={buttonClass("ghost", "md", "mt-4 w-full")}>
          {P.manual}
        </button>
      </div>
    );
  }

  const flagsFor = (f: PurchaseField) => flags.filter((x) => FLAG_FIELD[x] === f);
  const field = (f: PurchaseField, opts: { dir?: "ltr" | "rtl"; type?: string; money?: boolean } = {}) => {
    const err = errors[f] ? (P.fieldErrors[errors[f]] ?? t.common.tryAgain) : null;
    const warn = flagsFor(f);
    return (
      <Field label={P.fields[f]} error={err} htmlFor={`p-${f}`}>
        {opts.money ? (
          <div dir="ltr" className="relative">
            <span className="pointer-events-none absolute start-3.5 top-1/2 -translate-y-1/2 text-[14px] font-bold text-muted">SAR</span>
            <input id={`p-${f}`} value={form[f]} onChange={(e) => edit(f, e.target.value)} inputMode="decimal" className={cn(inputClass, "tnum ps-14", warn.length && "border-part")} aria-invalid={!!err} />
          </div>
        ) : (
          <input id={`p-${f}`} type={opts.type ?? "text"} value={form[f]} onChange={(e) => edit(f, e.target.value)} dir={opts.dir} className={cn(inputClass, warn.length && "border-part")} aria-invalid={!!err} />
        )}
        {!err && warn.length
          ? warn.map((w) => (
              <span key={w} className="flex gap-1.5 text-[13.5px] leading-snug text-part">
                <Icon.alert size={16} className="mt-0.5 shrink-0" />
                {P.flags[w]}
              </span>
            ))
          : null}
      </Field>
    );
  };

  return (
    <div className={cn("mt-5 grid gap-6", imported && "lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]")}>
      {imported ? (
        <section aria-label={P.preview} className="overflow-hidden rounded-panel border border-rule bg-well lg:sticky lg:top-6 lg:h-[calc(100vh-120px)]">
          {imported.pdf ? (
            <iframe src={imported.url} title={P.preview} className="h-[60vh] w-full lg:h-full" />
          ) : (
            // A local object URL, so next/image has nothing to optimise.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={imported.url} alt={P.preview} className="h-auto max-h-[70vh] w-full object-contain lg:h-full lg:max-h-none" />
          )}
        </section>
      ) : null}

      <form
        noValidate
        className="grid content-start gap-4 rounded-panel border border-rule bg-paper p-5 sm:p-6"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        {imported ? (
          <div>
            <h2 className="text-[18px] font-extrabold text-ink">{P.review}</h2>
            <p className="mt-1 text-[14px] text-muted">{P.reviewHint}</p>
          </div>
        ) : null}
        {imported?.currency && imported.currency !== "SAR" ? <p className="rounded-control bg-part-soft px-4 py-3 text-[14px] text-part">{P.currency(imported.currency)}</p> : null}
        {!canImport && !imported ? <p className="rounded-control bg-well px-4 py-3 text-[13.5px] text-muted">{P.notConfigured}</p> : null}

        <div className="grid gap-4 sm:grid-cols-2">
          {field("supplierNameAr", { dir: "rtl" })}
          {field("supplierNameEn", { dir: "ltr" })}
          {field("supplierVat", { dir: "ltr" })}
          {field("invoiceNumber", { dir: "ltr" })}
          {field("issueDate", { type: "date", dir: "ltr" })}
        </div>
        <div className="grid gap-4 sm:grid-cols-3">{AMOUNTS.map((f) => <div key={f}>{field(f, { money: true })}</div>)}</div>

        <div className="mt-1 flex flex-wrap gap-3">
          <button type="submit" disabled={saving} className={buttonClass("primary", "lg", "flex-1")}>
            {saving ? <Spinner /> : null}
            {P.save}
          </button>
          {canImport ? (
            <button
              type="button"
              onClick={() => {
                setImported(null);
                setForm(toForm(null));
                setFlags([]);
                setErrors({});
                setStage("pick");
              }}
              className={buttonClass("outline", "lg")}
            >
              {P.another}
            </button>
          ) : null}
        </div>
      </form>
    </div>
  );
}
