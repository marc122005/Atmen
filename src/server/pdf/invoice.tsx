import "server-only";

import {
  Document,
  Page,
  renderToBuffer,
  StyleSheet,
  Text,
  type TextProps,
  View,
} from "@react-pdf/renderer";
import { createTranslator } from "next-intl";

import { type Locale, TEXT_DIRECTION } from "~/i18n/config";
import { formatDate, formatMoney } from "~/lib/format";
import { getDirection } from "~/lib/text-direction";
import { loadPrintable, PDF_FONTS, type Printable } from "~/server/pdf/text";
import type { InvoiceDetails } from "~/server/services/clinic-invoices";
import ar from "../../../messages/ar.json";
import en from "../../../messages/en.json";

const MESSAGES = { ar, en };
const TEXT = { fontSize: 10, lineHeight: 1.45 };

/** Only black and grey, so it also prints well (UI-14). */
const styles = StyleSheet.create({
  page: {
    paddingTop: 36,
    paddingBottom: 52,
    paddingHorizontal: 40,
    fontFamily: PDF_FONTS,
    color: "black",
  },
  muted: { color: "dimgray" },
  bold: { fontWeight: 700 },
  clinic: { fontSize: 16, fontWeight: 700 },
  title: { fontSize: 14, fontWeight: 700 },
  header: {
    gap: 2,
    paddingBottom: 12,
    borderBottomWidth: 1.5,
    borderColor: "black",
  },
  facts: { gap: 3, paddingVertical: 12 },
  row: {
    gap: 10,
    paddingVertical: 7,
    borderBottomWidth: 1,
    borderColor: "lightgray",
  },
  totals: { gap: 4, paddingTop: 12 },
  notes: { gap: 4, paddingTop: 18 },
  label: { width: 105, color: "dimgray" },
  value: { flex: 1 },
  name: { flex: 3 },
  count: { flex: 0.8 },
  money: { flex: 1.4 },
  /** As wide as the three columns before the last, with the two gaps between them. */
  beforeLast: { flexGrow: 5.2, flexShrink: 1, flexBasis: 20 },
  footer: {
    position: "absolute",
    bottom: 24,
    left: 40,
    right: 40,
    justifyContent: "space-between",
  },
  small: { fontSize: 8.5, color: "dimgray" },
});
type Style = Exclude<TextProps["style"], readonly unknown[] | undefined>;

export async function renderInvoicePdf(
  invoice: InvoiceDetails,
  locale: Locale,
) {
  const toPrintable = await loadPrintable();
  return renderToBuffer(<Invoice {...{ invoice, locale, toPrintable }} />);
}

function Invoice({
  invoice,
  locale,
  toPrintable,
}: {
  invoice: InvoiceDetails;
  locale: Locale;
  toPrintable: Printable;
}) {
  const t = createTranslator({
    locale,
    messages: MESSAGES[locale],
    namespace: "clinicFinance",
  });
  const tRecords = createTranslator({
    locale,
    messages: MESSAGES[locale],
    namespace: "records",
  });
  const isRtl = TEXT_DIRECTION[locale] === "rtl";
  const flexDirection = isRtl ? "row-reverse" : "row";
  const textAlign = isRtl ? "right" : "left";
  const getName = ({ nameAr, nameEn }: { nameAr: string; nameEn: string }) =>
    locale === "ar" ? nameAr : nameEn;

  /** Text on the side of the page's language, read in its own direction. */
  const line = (text: string, style: Style = {}) => {
    const printable = toPrintable(text);
    return (
      <Text
        style={[TEXT, style, { textAlign, direction: getDirection(printable) }]}
      >
        {printable}
      </Text>
    );
  };
  const money = (piasters: number, style: Style = {}) =>
    line(formatMoney(piasters, locale), style);
  const pair = (label: string, value: string) => (
    <View style={{ flexDirection, gap: 10 }}>
      {line(label, styles.label)}
      {line(value, styles.value)}
    </View>
  );
  /** Under the table, in line with its last column. */
  const total = (label: string, piasters: number, style: Style = {}) => (
    <View wrap={false} style={{ flexDirection, gap: 10 }}>
      {line(label, { ...style, ...styles.beforeLast })}
      {money(piasters, { ...style, ...styles.money })}
    </View>
  );

  const { branch, visit, issuedAt, dueAt, paidAt } = invoice;
  const left = invoice.totalPiasters - invoice.paidPiasters;
  return (
    <Document
      title={`${t("pdf.title")} ${invoice.number}`}
      author="Atmen"
      language={locale}
    >
      <Page size="A4" style={styles.page}>
        <View style={styles.header}>
          {line(getName(invoice.clinic), styles.clinic)}
          {branch &&
            line([branch.name, branch.addressLine].join(" · "), styles.muted)}
        </View>
        <View style={styles.facts}>
          {line(t("pdf.title"), styles.title)}
          {pair(t("pdf.number"), invoice.number)}
          {issuedAt && pair(t("pdf.issued"), formatDate(issuedAt, locale))}
          {paidAt
            ? pair(t("pdf.paidOn"), formatDate(paidAt, locale))
            : dueAt && pair(t("pdf.due"), formatDate(dueAt, locale))}
          {pair(t("pdf.patient"), invoice.patientName)}
          {visit &&
            pair(
              t("pdf.doctor"),
              tRecords("doctor", { name: visit.doctorName }),
            )}
          {visit && pair(t("pdf.visit"), formatDate(visit.startsAt, locale))}
        </View>
        <View style={[styles.row, { flexDirection, borderColor: "black" }]}>
          {line(t("pdf.item"), { ...styles.bold, ...styles.name })}
          {line(t("pdf.quantity"), { ...styles.bold, ...styles.count })}
          {line(t("pdf.price"), { ...styles.bold, ...styles.money })}
          {line(t("pdf.amount"), { ...styles.bold, ...styles.money })}
        </View>
        {invoice.items.map((item) => (
          <View
            key={item.id}
            wrap={false}
            style={[styles.row, { flexDirection }]}
          >
            {line(getName(item), styles.name)}
            {line(String(item.quantity), styles.count)}
            {money(item.unitPricePiasters, styles.money)}
            {money(item.totalPiasters, styles.money)}
          </View>
        ))}
        <View style={styles.totals}>
          {total(t("pdf.total"), invoice.totalPiasters, styles.bold)}
          {total(t("pdf.paid"), invoice.paidPiasters)}
          {left > 0 && total(t("pdf.left"), left, styles.bold)}
        </View>
        {invoice.creditNotes.length > 0 && (
          <View style={styles.notes}>
            {line(t("pdf.creditNotes"), styles.title)}
            {invoice.creditNotes.map((note) => (
              <View key={note.id} wrap={false}>
                {total(formatDate(note.createdAt, locale), note.amountPiasters)}
                {line(note.reason, styles.muted)}
              </View>
            ))}
          </View>
        )}
        <View fixed style={[styles.footer, { flexDirection }]}>
          {line(`${invoice.number} · Atmen | أطمن`, styles.small)}
          <Text
            style={styles.small}
            render={({ pageNumber, totalPages }) =>
              `${pageNumber} / ${totalPages}`
            }
          />
        </View>
      </Page>
    </Document>
  );
}
