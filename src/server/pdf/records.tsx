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
import { formatDate } from "~/lib/format";
import {
  getLabRange,
  getLabValue,
  getMedicineName,
  getMedicineUse,
  getRecordFacts,
  getTypeName,
  type RecordTexts,
} from "~/lib/record-facts";
import { getDirection } from "~/lib/text-direction";
import { loadPrintable, PDF_FONTS, type Printable } from "~/server/pdf/text";
import type { RecordDetails } from "~/server/services/medical-record";
import ar from "../../../messages/ar.json";
import en from "../../../messages/en.json";

const MESSAGES = { ar, en };
/** Set on every text, together: a line is as high as the size next to it says. */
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
  title: { fontSize: 20, fontWeight: 700 },
  header: {
    gap: 3,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderColor: "black",
  },
  record: {
    gap: 3,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderColor: "lightgray",
  },
  recordTitle: { fontSize: 13, fontWeight: 700 },
  part: { paddingTop: 5, fontWeight: 700 },
  label: { width: 105, color: "dimgray" },
  value: { flex: 1 },
  cell: { flex: 1 },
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

type Person = { fullName: string; mrn: string; dateOfBirth: Date | null };

export async function renderRecordsPdf(
  person: Person,
  records: RecordDetails[],
  locale: Locale,
  now: Date,
) {
  const toPrintable = await loadPrintable();
  const t = createTranslator({
    locale,
    messages: MESSAGES[locale],
    namespace: "records",
  }) as RecordTexts;
  return renderToBuffer(
    <Records {...{ person, records, locale, now, t, toPrintable }} />,
  );
}

type Context = { locale: Locale; t: RecordTexts; toPrintable: Printable };

function Records({
  person: { fullName, mrn, dateOfBirth },
  records,
  now,
  ...context
}: Context & { person: Person; records: RecordDetails[]; now: Date }) {
  const { locale, t, toPrintable } = context;
  const flexDirection =
    TEXT_DIRECTION[locale] === "rtl" ? "row-reverse" : "row";
  const textAlign = TEXT_DIRECTION[locale] === "rtl" ? "right" : "left";

  /** Text on the side of the page's language, read in its own direction. */
  const line = (text: string, style: Style = {}, key?: React.Key) => {
    const printable = toPrintable(text);
    return (
      <Text
        key={key}
        style={[TEXT, style, { textAlign, direction: getDirection(printable) }]}
      >
        {printable}
      </Text>
    );
  };
  /** Never alone at the end of a page. */
  const heading = (text: string) => (
    <View minPresenceAhead={40}>{line(text, styles.part)}</View>
  );
  /** Each part in its own direction, one after the other. */
  const parts = (texts: string[], separator: string, style: Style) => (
    <View style={{ flexDirection, flexWrap: "wrap", columnGap: 3 }}>
      {texts.flatMap((text, index) => [
        index > 0 && line(separator, style, `${index}-separator`),
        line(text, { ...style, maxWidth: "100%" }, index),
      ])}
    </View>
  );
  /** In the direction of the name, so its strength comes after it: "Aspirin 81 mg". */
  const medicine = (texts: string[]) => {
    const isReversed = getDirection(texts[0] ?? "") === "rtl";
    const isOnStart = isReversed === (flexDirection === "row-reverse");
    return (
      <View
        style={{
          flexDirection: isReversed ? "row-reverse" : "row",
          justifyContent: isOnStart ? "flex-start" : "flex-end",
          flexWrap: "wrap",
          columnGap: 3,
        }}
      >
        {texts.map((text, index) => line(text, { maxWidth: "100%" }, index))}
      </View>
    );
  };
  const pair = (label: string, value: string, key: React.Key) => (
    <View key={key} style={{ flexDirection, gap: 10 }}>
      {line(label, styles.label)}
      {line(value, styles.value)}
    </View>
  );

  return (
    <Document title={t("pdf.title")} author="Atmen" language={locale}>
      <Page size="A4" style={styles.page}>
        <View style={styles.header}>
          {line("Atmen | أطمن", { ...styles.bold, ...styles.muted })}
          {line(t("pdf.title"), styles.title)}
          {pair(t("pdf.name"), fullName, "name")}
          {pair(t("pdf.mrn"), mrn, "mrn")}
          {dateOfBirth &&
            pair(t("pdf.dateOfBirth"), formatDate(dateOfBirth, locale), "born")}
          {pair(t("pdf.madeOn"), formatDate(now, locale), "made")}
        </View>
        {records.length === 0 && (
          <View style={styles.record}>{line(t("empty.title"))}</View>
        )}
        {records.map((record) => (
          <View key={record.id} style={styles.record}>
            {/* A title is never alone at the end of a page. */}
            <View minPresenceAhead={40} wrap={false}>
              {line(
                `${formatDate(record.occurredAt, locale)} · ${getTypeName(t, record.type, record.doctorName)}`,
                styles.muted,
              )}
              {line(record.title, styles.recordTitle)}
            </View>
            {getRecordFacts(record, t, locale).map(({ name, value }, index) =>
              pair(t(`details.${name}`), value, index),
            )}
            {record.labResults.length > 0 && heading(t("details.results"))}
            {record.labResults.map((result) => {
              const range = getLabRange(result);
              return (
                <View
                  key={result.id}
                  wrap={false}
                  style={{ flexDirection, gap: 10 }}
                >
                  {line(result.testName, { flex: 2 })}
                  {line(getLabValue(result), {
                    ...styles.cell,
                    ...styles.bold,
                  })}
                  {line(t(`flag.${result.flag}`), styles.cell)}
                  <View style={{ flex: 1.6, flexDirection, gap: 4 }}>
                    {range && line(t("pdf.range"), styles.muted)}
                    {range && line(range, { ...styles.muted, flexShrink: 1 })}
                  </View>
                </View>
              );
            })}
            {record.prescription && record.prescription.items.length > 0 && (
              <>
                {heading(t("details.medicines"))}
                {record.prescription.items.map((item) => (
                  <View key={item.id} wrap={false}>
                    {medicine(getMedicineName(item))}
                    {parts(getMedicineUse(item, t, locale), "·", styles.muted)}
                  </View>
                ))}
              </>
            )}
            {record.files.map(({ id, originalName }, index) =>
              pair(
                index === 0 ? t("details.files") : "",
                originalName ?? t("details.unnamedFile", { number: index + 1 }),
                id,
              ),
            )}
          </View>
        ))}
        <View fixed style={[styles.footer, { flexDirection }]}>
          {line(`${fullName} · ${mrn}`, styles.small)}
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
