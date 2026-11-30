// Generates the test set for invoice import: realistic Saudi supplier invoices
// with the right answer for every field. Same seed, same invoices.
//
// The invoices are made up (companies, VAT numbers, items), but they are laid
// out the way real ones are, including the parts that trip readers up: the
// buyer's VAT number printed next to the supplier's, discounts before VAT,
// Arabic-Indic digits, Hijri dates beside Gregorian ones, due dates near issue
// dates, and photos taken at an angle.

import type { PurchaseFields } from "../../src/lib/purchase";

export type Layout = "bilingual" | "english" | "arabic" | "receipt";
export type Format = "pdf" | "photo";
export type Case = { id: string; layout: Layout; format: Format; truth: PurchaseFields; html: string };

export const BUYER = { nameEn: "Naqsh Design Studio", nameAr: "استوديو نقش للتصميم", vat: "310298765400003" };

type Supplier = { en: string; ar: string; cityEn: string; cityAr: string; items: [string, string, number, string][] };

// name EN, name AR, price (SAR), unit
const SUPPLIERS: Supplier[] = [
  { en: "Al Waha Office Supplies Co.", ar: "شركة الواحة للأدوات المكتبية", cityEn: "Riyadh", cityAr: "الرياض", items: [["A4 copy paper, box of 5 reams", "ورق تصوير A4 كرتون 5 رزم", 92.5, "box"], ["Toner cartridge HP 26A", "حبر طابعة HP 26A", 385, "pc"], ["Ballpoint pens, pack of 50", "أقلام حبر جاف عبوة 50", 37.75, "pack"], ["Archive box files", "ملفات أرشيف", 14.2, "pc"]] },
  { en: "Najd Print House", ar: "دار نجد للطباعة", cityEn: "Riyadh", cityAr: "الرياض", items: [["Business cards, 500", "كروت شخصية 500", 145, "set"], ["Roll-up banner 85x200", "بنر رول أب 85×200", 310, "pc"], ["Brochure A5, 1,000 copies", "بروشور A5 عدد 1000", 1240, "job"], ["Foam board mounting", "تثبيت على فوم بورد", 88, "pc"]] },
  { en: "Sahara Cloud Services LLC", ar: "شركة صحارى للخدمات السحابية", cityEn: "Jeddah", cityAr: "جدة", items: [["Cloud hosting, monthly", "استضافة سحابية شهرية", 1450, "month"], ["Domain renewal .sa", "تجديد نطاق .sa", 230, "year"], ["Backup storage 1 TB", "تخزين احتياطي 1 تيرابايت", 199, "month"], ["SSL certificate", "شهادة SSL", 420, "year"]] },
  { en: "Rawabi Furniture Trading", ar: "مؤسسة الروابي لتجارة الأثاث", cityEn: "Dammam", cityAr: "الدمام", items: [["Ergonomic office chair", "كرسي مكتب طبي", 1180, "pc"], ["Meeting table 240 cm", "طاولة اجتماعات 240 سم", 3650, "pc"], ["Bookshelf, oak", "مكتبة خشب بلوط", 960, "pc"], ["Delivery and assembly", "توصيل وتركيب", 250, "job"]] },
  { en: "Qamar Electronics", ar: "قمر للإلكترونيات", cityEn: "Riyadh", cityAr: "الرياض", items: [["27-inch monitor", "شاشة 27 بوصة", 1299, "pc"], ["Wireless keyboard and mouse", "لوحة مفاتيح وفأرة لاسلكية", 189, "set"], ["USB-C hub", "موزع USB-C", 145.5, "pc"], ["Graphics tablet", "لوح رسم رقمي", 2340, "pc"]] },
  { en: "Diyafa Catering Est.", ar: "مؤسسة ضيافة للإعاشة", cityEn: "Khobar", cityAr: "الخبر", items: [["Coffee and dates tray", "صينية قهوة وتمر", 175, "tray"], ["Lunch box", "وجبة غداء", 42, "box"], ["Arabic coffee, 1 kg", "قهوة عربية 1 كجم", 118, "kg"], ["Water, carton of 40", "مياه كرتون 40", 19.5, "carton"]] },
  { en: "Masar Logistics", ar: "مسار للخدمات اللوجستية", cityEn: "Jeddah", cityAr: "جدة", items: [["Courier, Riyadh to Jeddah", "شحن من الرياض إلى جدة", 65, "parcel"], ["Same-day delivery", "توصيل في نفس اليوم", 45, "trip"], ["Packing materials", "مواد تغليف", 38.4, "set"], ["Insurance on goods", "تأمين البضائع", 120, "job"]] },
  { en: "Thuraya Telecom", ar: "الثريا للاتصالات", cityEn: "Riyadh", cityAr: "الرياض", items: [["Business fibre 500 Mbps", "ألياف أعمال 500 ميجابت", 899, "month"], ["Mobile line, business", "خط جوال أعمال", 230, "month"], ["Router rental", "إيجار راوتر", 35, "month"], ["Static IP", "عنوان IP ثابت", 50, "month"]] },
  { en: "Bayt Al Fann Art Supplies", ar: "بيت الفن لأدوات الرسم", cityEn: "Madinah", cityAr: "المدينة المنورة", items: [["Canvas 60x90", "لوحة كانفاس 60×90", 78, "pc"], ["Acrylic paint set", "طقم ألوان أكريليك", 264, "set"], ["Brush set, synthetic", "طقم فرش صناعية", 96.25, "set"], ["Sketchbook A3", "دفتر رسم A3", 55, "pc"]] },
  { en: "Nakheel Facility Management", ar: "النخيل لإدارة المرافق", cityEn: "Riyadh", cityAr: "الرياض", items: [["Office cleaning, monthly", "تنظيف المكتب شهريًا", 2200, "month"], ["AC maintenance visit", "زيارة صيانة مكيفات", 350, "visit"], ["Pest control", "مكافحة حشرات", 400, "visit"], ["Plumbing repair", "إصلاح سباكة", 275, "job"]] },
];

const AR_DIGITS = "٠١٢٣٤٥٦٧٨٩";
const arDigits = (s: string) => s.replace(/\d/g, (d) => AR_DIGITS[Number(d)]).replace(/\./g, "٫").replace(/,/g, "٬");
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTHS_AR = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];

function rng(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (lo: number, hi: number) => lo + Math.floor(next() * (hi - lo + 1)),
    pick: <T,>(xs: readonly T[]) => xs[Math.floor(next() * xs.length)],
    chance: (p: number) => next() < p,
  };
}

const money = (minor: number) => (minor / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const plain = (minor: number) => (minor / 100).toFixed(2);
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const hijri = (day: string) => new Intl.DateTimeFormat("ar-SA-u-ca-islamic-umalqura-nu-arab", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`));

function vatNumber(r: ReturnType<typeof rng>) {
  let s = "3";
  for (let i = 0; i < 13; i++) s += String(r.int(0, 9));
  return `${s}3`;
}

export function makeCases(n = 50, seed = 20261130): Case[] {
  const r = rng(seed);
  const layouts: Layout[] = ["bilingual", "english", "arabic", "receipt"];
  const out: Case[] = [];
  const vats = new Map<string, string>();
  for (let i = 0; i < n; i++) {
    const layout = layouts[i % layouts.length];
    const format: Format = layout === "receipt" ? (r.chance(0.8) ? "photo" : "pdf") : r.chance(0.45) ? "photo" : "pdf";
    const sup = r.pick(SUPPLIERS);
    if (!vats.has(sup.en)) vats.set(sup.en, vatNumber(r));
    const vat = vats.get(sup.en)!;
    const issueDate = addDays("2026-01-04", r.int(0, 320));
    const number = r.pick([`INV-${r.int(2026, 2026)}-${String(r.int(1, 9999)).padStart(4, "0")}`, `${r.int(10000, 99999)}`, `SI/${r.int(100, 999)}/${String(r.int(1, 999)).padStart(3, "0")}`, `F${r.int(100000, 999999)}`]);

    const lineCount = layout === "receipt" ? r.int(1, 3) : r.int(1, 4);
    const lines = Array.from({ length: lineCount }, () => {
      const [en, ar, price, unit] = r.pick(sup.items);
      const qty = r.pick([1, 1, 1, 2, 3, 4, 5, 10, 12]);
      const unitMinor = Math.round(price * 100);
      return { en, ar, unit, qty, unitMinor, net: unitMinor * qty };
    });
    const gross = lines.reduce((a, l) => a + l.net, 0);
    const discount = layout !== "receipt" && r.chance(0.3) ? Math.round(gross * r.pick([0.05, 0.1, 0.15])) : 0;
    const taxable = gross - discount;
    const vatAmt = Math.round(taxable * 0.15);
    const total = taxable + vatAmt;

    const truth: PurchaseFields = {
      supplierNameAr: layout === "english" ? null : sup.ar,
      supplierNameEn: layout === "arabic" ? null : sup.en,
      supplierVat: vat,
      invoiceNumber: number,
      issueDate,
      subtotal: taxable,
      vat: vatAmt,
      total,
    };

    const style = {
      spacedVat: r.chance(0.3),
      dateStyle: r.pick(["dmy", "iso", "long"] as const),
      showDue: r.chance(0.5),
      showHijri: layout === "arabic" || r.chance(0.3),
      grouping: r.chance(0.7),
    };
    const html = render({ layout, sup, vat, number, issueDate, lines, gross, discount, taxable, vatAmt, total, style, dueDate: addDays(issueDate, r.pick([15, 30, 45])) });
    out.push({ id: String(i + 1).padStart(3, "0"), layout, format, truth, html });
  }
  return out;
}

type RenderIn = {
  layout: Layout;
  sup: Supplier;
  vat: string;
  number: string;
  issueDate: string;
  dueDate: string;
  lines: { en: string; ar: string; unit: string; qty: number; unitMinor: number; net: number }[];
  gross: number;
  discount: number;
  taxable: number;
  vatAmt: number;
  total: number;
  style: { spacedVat: boolean; dateStyle: "dmy" | "iso" | "long"; showDue: boolean; showHijri: boolean; grouping: boolean };
};

function render(x: RenderIn): string {
  const ar = x.layout === "arabic";
  const num = (minor: number) => {
    const s = x.style.grouping ? money(minor) : plain(minor);
    return ar ? arDigits(s) : s;
  };
  const vatText = (v: string) => {
    const s = x.style.spacedVat ? v.replace(/(\d{3})(?=\d)/g, "$1 ") : v;
    return ar ? arDigits(s) : s;
  };
  const date = (d: string) => {
    const [y, m, dd] = d.split("-");
    if (ar) return arDigits(x.style.dateStyle === "iso" ? d : `${Number(dd)} ${MONTHS_AR[Number(m) - 1]} ${y}`) + (x.style.showHijri ? ` م (${hijri(d)})` : " م");
    const g = x.style.dateStyle === "iso" ? d : x.style.dateStyle === "dmy" ? `${dd}/${m}/${y}` : `${Number(dd)} ${MONTHS[Number(m) - 1]} ${y}`;
    return x.style.showHijri ? `${g} (${hijri(d)})` : g;
  };
  const q = (n: number) => (ar ? arDigits(String(n)) : String(n));

  if (x.layout === "receipt") {
    return page(
      "receipt",
      `<div class="rc">
  <div class="c b big">${esc(x.sup.ar)}</div>
  <div class="c b">${esc(x.sup.en)}</div>
  <div class="c">${esc(x.sup.cityEn)} - ${esc(x.sup.cityAr)}</div>
  <div class="c">VAT No. الرقم الضريبي: ${vatText(x.vat)}</div>
  <div class="c b mt">فاتورة ضريبية مبسطة<br/>Simplified Tax Invoice</div>
  <div class="row"><span>No. رقم</span><span>${esc(x.number)}</span></div>
  <div class="row"><span>Date التاريخ</span><span>${date(x.issueDate)} ${String(9 + (x.number.length % 9)).padStart(2, "0")}:${String((x.total / 100) % 60 | 0).padStart(2, "0")}</span></div>
  <hr/>
  ${x.lines.map((l) => `<div>${esc(l.ar)}<br/>${esc(l.en)}</div><div class="row"><span>${l.qty} x ${num(l.unitMinor)}</span><span>${num(l.net)}</span></div>`).join("\n")}
  <hr/>
  <div class="row"><span>Total excl. VAT الإجمالي غير شامل الضريبة</span><span>${num(x.taxable)}</span></div>
  <div class="row"><span>VAT 15% ضريبة القيمة المضافة</span><span>${num(x.vatAmt)}</span></div>
  <div class="row b big"><span>Total الإجمالي</span><span>${num(x.total)}</span></div>
  <hr/>
  <div class="c">Paid by card مدفوع بالبطاقة</div>
  <div class="c qr">▦▦▦▦<br/>▦▦▦▦</div>
  <div class="c">شكرًا لزيارتكم - Thank you</div>
</div>`,
    );
  }

  const L = {
    bilingual: { title: "Tax Invoice فاتورة ضريبية", seller: "Seller البائع", buyer: "Buyer المشتري", vat: "VAT No. الرقم الضريبي", no: "Invoice No. رقم الفاتورة", date: "Issue date تاريخ الإصدار", supply: "Supply date تاريخ التوريد", due: "Due date تاريخ الاستحقاق", desc: "Description الوصف", qty: "Qty الكمية", price: "Unit price سعر الوحدة", amt: "Amount المبلغ", gross: "Subtotal المجموع", disc: "Discount الخصم", taxable: "Total taxable amount (excl. VAT) الإجمالي الخاضع للضريبة", vatL: "Total VAT 15% مجموع ضريبة القيمة المضافة", total: "Total amount due الإجمالي المستحق" },
    english: { title: "TAX INVOICE", seller: "From", buyer: "Bill to", vat: "VAT Reg. No.", no: "Invoice #", date: "Invoice date", supply: "Supply date", due: "Payment due", desc: "Item", qty: "Qty", price: "Rate", amt: "Amount", gross: "Subtotal", disc: "Discount", taxable: "Net amount (excl. VAT)", vatL: "VAT @ 15%", total: "TOTAL (SAR)" },
    arabic: { title: "فاتورة ضريبية", seller: "المورد", buyer: "العميل", vat: "الرقم الضريبي", no: "رقم الفاتورة", date: "تاريخ الفاتورة", supply: "تاريخ التوريد", due: "تاريخ الاستحقاق", desc: "البيان", qty: "الكمية", price: "سعر الوحدة", amt: "المبلغ", gross: "المجموع", disc: "الخصم", taxable: "الإجمالي قبل الضريبة", vatL: "ضريبة القيمة المضافة 15٪", total: "الإجمالي شامل الضريبة (ريال)" },
  }[x.layout];
  const supName = x.layout === "english" ? esc(x.sup.en) : x.layout === "arabic" ? esc(x.sup.ar) : `${esc(x.sup.en)}<br/>${esc(x.sup.ar)}`;
  const buyName = x.layout === "english" ? BUYER.nameEn : x.layout === "arabic" ? BUYER.nameAr : `${BUYER.nameEn}<br/>${BUYER.nameAr}`;
  const city = x.layout === "english" ? x.sup.cityEn : x.layout === "arabic" ? x.sup.cityAr : `${x.sup.cityEn} - ${x.sup.cityAr}`;
  const itemName = (l: RenderIn["lines"][number]) => (x.layout === "english" ? esc(l.en) : x.layout === "arabic" ? esc(l.ar) : `${esc(l.en)}<br/><span class="sub">${esc(l.ar)}</span>`);
  return page(
    x.layout,
    `<div class="inv${ar ? " rtl" : ""}">
  <header>
    <div class="party"><div class="lbl">${L.seller}</div><div class="name">${supName}</div><div>${esc(city)}</div><div>${L.vat}: <b>${vatText(x.vat)}</b></div></div>
    <div class="title">${L.title}</div>
  </header>
  <div class="meta">
    <div class="party"><div class="lbl">${L.buyer}</div><div class="name small">${buyName}</div><div>${L.vat}: ${vatText(BUYER.vat)}</div></div>
    <table class="kv">
      <tr><td>${L.no}</td><td><b>${esc(x.number)}</b></td></tr>
      <tr><td>${L.date}</td><td>${date(x.issueDate)}</td></tr>
      ${x.style.showDue ? `<tr><td>${L.supply}</td><td>${date(x.issueDate)}</td></tr><tr><td>${L.due}</td><td>${date(x.dueDate)}</td></tr>` : ""}
    </table>
  </div>
  <table class="lines">
    <thead><tr><th>#</th><th>${L.desc}</th><th>${L.qty}</th><th>${L.price}</th><th>${L.amt}</th></tr></thead>
    <tbody>${x.lines.map((l, i) => `<tr><td>${q(i + 1)}</td><td>${itemName(l)}</td><td>${q(l.qty)}</td><td>${num(l.unitMinor)}</td><td>${num(l.net)}</td></tr>`).join("")}</tbody>
  </table>
  <table class="totals">
    ${x.discount ? `<tr><td>${L.gross}</td><td>${num(x.gross)}</td></tr><tr><td>${L.disc}</td><td>(${num(x.discount)})</td></tr>` : ""}
    <tr><td>${L.taxable}</td><td>${num(x.taxable)}</td></tr>
    <tr><td>${L.vatL}</td><td>${num(x.vatAmt)}</td></tr>
    <tr class="grand"><td>${L.total}</td><td>${num(x.total)}</td></tr>
  </table>
  <footer>${ar ? "الدفع خلال ٣٠ يومًا بالتحويل البنكي." : "Payment by bank transfer within 30 days. Thank you for your business."}</footer>
</div>`,
  );
}

function page(kind: string, body: string) {
  return `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face { font-family: Kufi; src: url("__FONT_AR__") format("woff2"); unicode-range: U+0600-06FF, U+0750-077F, U+FB50-FDFF, U+FE70-FEFF; }
@font-face { font-family: Manrope; src: url("__FONT_EN__") format("woff2"); }
body { margin: 0; font-family: Kufi, Manrope, sans-serif; color: #1d1d1f; background: white; }
.inv { width: 760px; padding: 36px 40px; font-size: 13px; }
.rtl { direction: rtl; }
header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #333; padding-bottom: 14px; }
.title { font-size: 22px; font-weight: 800; }
.lbl { font-size: 11px; color: #666; text-transform: uppercase; }
.name { font-size: 17px; font-weight: 700; margin: 2px 0; }
.name.small { font-size: 14px; }
.meta { display: flex; justify-content: space-between; margin: 18px 0; gap: 24px; }
.kv td { padding: 2px 8px; }
table.lines { width: 100%; border-collapse: collapse; margin-top: 8px; }
table.lines th { background: #f0f0f3; text-align: start; padding: 7px; font-size: 11.5px; }
table.lines td { border-bottom: 1px solid #e3e3e8; padding: 7px; vertical-align: top; }
table.lines td:nth-child(n+3), table.lines th:nth-child(n+3) { text-align: end; }
.sub { color: #555; }
table.totals { margin-inline-start: auto; margin-top: 14px; min-width: 340px; }
table.totals td { padding: 4px 8px; } table.totals td:last-child { text-align: end; font-variant-numeric: tabular-nums; }
.grand td { border-top: 2px solid #333; font-weight: 800; font-size: 15px; }
footer { margin-top: 28px; color: #666; font-size: 11.5px; }
.rc { width: 300px; padding: 18px 14px; font-family: Kufi, "Courier New", monospace; font-size: 12.5px; line-height: 1.45; }
.rc .c { text-align: center; } .rc .b { font-weight: 700; } .rc .big { font-size: 15px; } .rc .mt { margin-top: 8px; }
.rc .row { display: flex; justify-content: space-between; gap: 10px; } .rc hr { border: 0; border-top: 1px dashed #444; }
.rc .qr { font-size: 22px; letter-spacing: -2px; margin: 6px 0; }
</style></head><body class="${kind}">${body}</body></html>`;
}
