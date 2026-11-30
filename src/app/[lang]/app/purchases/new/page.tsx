import type { Metadata } from "next";
import { Suspense } from "react";
import { AppShell, AppSkeleton, PageHead } from "@/components/app/shell";
import { PurchaseIntake } from "@/components/purchases/intake";
import { dict, isLang } from "@/lib/i18n";
import { readerConfigured } from "@/lib/invoice-reader";
import { serverNow } from "@/server/auth";
import { appPage } from "@/server/page";

export async function generateMetadata({ params }: PageProps<"/[lang]/app/purchases/new">): Promise<Metadata> {
  const { lang } = await params;
  return isLang(lang) ? { title: dict(lang).purchases.import, robots: { index: false } } : {};
}

export default function NewPurchase(props: PageProps<"/[lang]/app/purchases/new">) {
  return (
    <Suspense fallback={<AppSkeleton />}>
      <NewPurchaseRoute {...props} />
    </Suspense>
  );
}

async function NewPurchaseRoute({ params, searchParams }: PageProps<"/[lang]/app/purchases/new">) {
  const p = await appPage(params);
  const { lang, t, business } = p;
  const manual = (await searchParams).manual === "1";
  const canImport = readerConfigured();
  return (
    <AppShell lang={lang} user={p.account.user} business={business} section="purchases" altPath={`/${lang}/app/purchases/new${manual ? "?manual=1" : ""}`} now={serverNow()} wide>
      <PageHead title={manual || !canImport ? t.purchases.manualTitle : t.purchases.import} back={{ href: `/${lang}/app/purchases`, label: t.purchases.title }} />
      <PurchaseIntake lang={lang} manual={manual} canImport={canImport} />
    </AppShell>
  );
}
