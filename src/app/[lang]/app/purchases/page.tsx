import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { deletePurchaseAction } from "@/app/[lang]/app/purchases/actions";
import { AppShell, AppSkeleton, PageHead } from "@/components/app/shell";
import { RunButton } from "@/components/doc/doc-actions";
import { Money } from "@/components/money";
import { buttonClass, Icon } from "@/components/ui";
import { formatDay } from "@/lib/dates";
import { dict, isLang } from "@/lib/i18n";
import { readerConfigured } from "@/lib/invoice-reader";
import { serverNow } from "@/server/auth";
import { appPage } from "@/server/page";
import { purchasesOf } from "@/server/purchases";

export async function generateMetadata({ params }: PageProps<"/[lang]/app/purchases">): Promise<Metadata> {
  const { lang } = await params;
  return isLang(lang) ? { title: dict(lang).purchases.title, robots: { index: false } } : {};
}

export default function Purchases(props: PageProps<"/[lang]/app/purchases">) {
  return (
    <Suspense fallback={<AppSkeleton />}>
      <PurchasesRoute {...props} />
    </Suspense>
  );
}

async function PurchasesRoute({ params }: PageProps<"/[lang]/app/purchases">) {
  const p = await appPage(params);
  const { lang, t, business } = p;
  const P = t.purchases;
  const list = await purchasesOf(p.db, business.id);
  const base = `/${lang}/app/purchases`;
  const canImport = readerConfigured();
  return (
    <AppShell lang={lang} user={p.account.user} business={business} section="purchases" altPath={base} now={serverNow()}>
      <PageHead
        title={P.title}
        sub={P.body}
        actions={
          <>
            <Link href={`${base}/new?manual=1`} className={buttonClass("outline")}>
              {P.manual}
            </Link>
            {canImport ? (
              <Link href={`${base}/new`} className={buttonClass("primary")}>
                <Icon.plus size={18} strokeWidth={2.2} />
                {P.import}
              </Link>
            ) : null}
          </>
        }
      />
      {!canImport ? <p className="mb-5 rounded-control bg-well px-4 py-3 text-[14px] text-muted">{P.notConfigured}</p> : null}
      {list.length === 0 ? (
        <p className="rounded-panel border border-dashed border-faint px-5 py-10 text-center text-[15px] text-muted">{P.empty}</p>
      ) : (
        <div className="overflow-hidden rounded-panel border border-rule bg-paper">
          <div aria-hidden className="hidden grid-cols-[minmax(0,1fr)_130px_110px_120px_110px_120px_52px] gap-4 border-b border-rule bg-well px-5 py-2.5 text-[12.5px] font-semibold text-muted md:grid">
            <span>{P.cols.supplier}</span>
            <span>{P.cols.number}</span>
            <span>{P.cols.date}</span>
            <span className="text-end">{P.cols.subtotal}</span>
            <span className="text-end">{P.cols.vat}</span>
            <span className="text-end">{P.cols.total}</span>
            <span />
          </div>
          <ul className="divide-y divide-rule-2">
            {list.map((x) => {
              const name = lang === "ar" ? x.supplierNameAr || x.supplierNameEn : x.supplierNameEn || x.supplierNameAr;
              const note = x.source === "import" ? `${P.imported} · ${P.corrected(x.corrected.length)}` : P.typed;
              return (
                <li key={x.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-4 py-3 sm:px-5 md:grid-cols-[minmax(0,1fr)_130px_110px_120px_110px_120px_52px]">
                  <span className="min-w-0">
                    <span className="block truncate text-[15px] font-bold text-ink">{name}</span>
                    <span className="block truncate text-[12.5px] text-muted">
                      {x.supplierVat ? <span dir="ltr">{x.supplierVat}</span> : null}
                      {x.supplierVat ? " · " : null}
                      {note}
                    </span>
                  </span>
                  <span className="hidden truncate text-[14px] text-ink-2 md:block" dir="ltr">
                    {x.invoiceNumber ?? "—"}
                  </span>
                  <span className="hidden text-[14px] text-ink-2 md:block">{formatDay(x.issueDate, lang)}</span>
                  <span className="hidden text-end text-[14px] text-ink-2 md:block">
                    <Money value={x.subtotal} lang={lang} />
                  </span>
                  <span className="hidden text-end text-[14px] text-ink-2 md:block">
                    <Money value={x.vat} lang={lang} />
                  </span>
                  <span className="text-end text-[14.5px] font-semibold text-ink">
                    <Money value={x.total} lang={lang} />
                    <span className="block text-[12.5px] font-normal text-muted md:hidden">{formatDay(x.issueDate, lang)}</span>
                  </span>
                  <span className="col-span-2 flex justify-end md:col-span-1">
                    <RunButton action={deletePurchaseAction.bind(null, x.id)} variant="ghost" confirm={{ text: P.deleteConfirm, cancel: t.common.cancel }}>
                      <Icon.trash size={17} />
                      <span className="sr-only">{P.delete}</span>
                    </RunButton>
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </AppShell>
  );
}
