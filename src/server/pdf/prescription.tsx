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
  getMedicineName,
  getMedicineUse,
  type PrescribedMedicine,
  type RecordTexts,
} from "~/lib/record-facts";
import { getDirection } from "~/lib/text-direction";
import { getAge } from "~/lib/time";
import { loadPrintable, PDF_FONTS, type Printable } from "~/server/pdf/text";
import ar from "../../../messages/ar.json";
import en from "../../../messages/en.json";

const MESSAGES = { ar, en };
const TEXT = { fontSize: 10, lineHeight: 1.45 };

/** Only black and grey, so it also prints well (UI-14). */
const styles = StyleSheet.create({
  page: {
    paddingTop: 32,
    paddingBottom: 48,
    paddingHorizontal: 32,
    fontFamily: PDF_FONTS,
    color: "black",
  },
  muted: { color: "dimgray" },
  bold: { fontWeight: 700 },
  doctor: { fontSize: 15, fontWeight: 700 },
  header: {
    gap: 2,
    paddingBottom: 10,
    borderBottomWidth: 1.5,
    borderColor: "black",
  },
  patient: {
    gap: 2,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderColor: "lightgray",
  },
  rx: { fontSize: 18, fontWeight: 700, paddingTop: 10 },
  item: { gap: 1, paddingVertical: 7 },
  drug: { fontSize: 12, fontWeight: 700 },
  notes: { gap: 2, paddingTop: 10 },
  signature: { width: 170, gap: 26, paddingTop: 26 },
  signatureLine: { borderTopWidth: 1, borderColor: "black" },
  footer: {
    position: "absolute",
    bottom: 22,
    left: 32,
    right: 32,
    justifyContent: "space-between",
  },
  small: { fontSize: 8, color: "dimgray" },
});
type Style = Exclude<TextProps["style"], readonly unknown[] | undefined>;
type Names = { nameAr: string; nameEn: string };

export type PrintedPrescription = {
  issuedAt: Date;
  notes: string | null;
  items: PrescribedMedicine[];
  patient: { fullName: string; mrn: string; dateOfBirth: Date | null };
  clinic: Names | null;
  doctor: {
    name: string;
    title: string | null;
    licenseNumber: string;
    specialty: Names | null;
  };
};

export async function renderPrescriptionPdf(
  prescription: PrintedPrescription,
  locale: Locale,
  now: Date,
) {
  const toPrintable = await loadPrintable();
  return renderToBuffer(
    <Prescription {...{ prescription, locale, now, toPrintable }} />,
  );
}

function Prescription({
  prescription: { issuedAt, notes, items, patient, clinic, doctor },
  locale,
  now,
  toPrintable,
}: {
  prescription: PrintedPrescription;
  locale: Locale;
  now: Date;
  toPrintable: Printable;
}) {
  const messages = MESSAGES[locale];
  const t = createTranslator({ locale, messages, namespace: "prescription" });
  const tRecords = createTranslator({
    locale,
    messages,
    namespace: "records",
  }) as RecordTexts;
  const isRtl = TEXT_DIRECTION[locale] === "rtl";
  const flexDirection = isRtl ? "row-reverse" : "row";
  const inLocale = ({ nameAr, nameEn }: Names) =>
    locale === "ar" ? nameAr : nameEn;

  /** Text on the side of the page's language, read in its own direction. */
  const line = (text: string, style: Style = {}, key?: React.Key) => {
    const printable = toPrintable(text);
    return (
      <Text
        key={key}
        style={[
          TEXT,
          style,
          {
            textAlign: isRtl ? "right" : "left",
            direction: getDirection(printable),
          },
        ]}
      >
        {printable}
      </Text>
    );
  };
  const pair = (label: string, value: string) => (
    <View style={{ flexDirection, gap: 8 }}>
      {line(label, { ...styles.muted, width: 80 })}
      {line(value, { flex: 1 })}
    </View>
  );
  /** In the direction of the name, so its strength comes after it: "Aspirin 81 mg". */
  const medicine = (texts: string[]) => {
    const isReversed = getDirection(texts[0] ?? "") === "rtl";
    return (
      <View
        style={{
          flexDirection: isReversed ? "row-reverse" : "row",
          justifyContent: isReversed === isRtl ? "flex-start" : "flex-end",
          flexWrap: "wrap",
          columnGap: 4,
        }}
      >
        {texts.map((text, index) =>
          line(text, { ...styles.drug, maxWidth: "100%" }, index),
        )}
      </View>
    );
  };

  return (
    <Document title={t("title")} author="Atmen" language={locale}>
      <Page size="A5" style={styles.page}>
        <View style={styles.header}>
          {line(tRecords("doctor", { name: doctor.name }), styles.doctor)}
          {doctor.title && line(doctor.title)}
          {doctor.specialty && line(inLocale(doctor.specialty))}
          {clinic && line(inLocale(clinic), styles.bold)}
          {line(t("license", { number: doctor.licenseNumber }), styles.muted)}
        </View>
        <View style={styles.patient}>
          {pair(t("patient"), patient.fullName)}
          {patient.dateOfBirth &&
            pair(
              t("age"),
              t("years", { age: getAge(patient.dateOfBirth, now) }),
            )}
          {pair(t("fileNumber"), patient.mrn)}
          {pair(t("date"), formatDate(issuedAt, locale))}
        </View>
        {line("Rx", styles.rx)}
        {items.map((item) => (
          <View key={item.id} wrap={false} style={styles.item}>
            {medicine(getMedicineName(item))}
            <View style={{ flexDirection, flexWrap: "wrap", columnGap: 4 }}>
              {getMedicineUse(item, tRecords, locale).flatMap((part, index) => [
                index > 0 && line("·", styles.muted, `${index}-separator`),
                line(part, { maxWidth: "100%" }, index),
              ])}
            </View>
          </View>
        ))}
        {notes && (
          <View style={styles.notes}>
            {line(t("notes"), styles.bold)}
            {line(notes)}
          </View>
        )}
        <View wrap={false} style={{ flexDirection: "row" }}>
          {!isRtl && <View style={{ flex: 1 }} />}
          <View style={styles.signature}>
            {line(t("signature"), styles.muted)}
            <View style={styles.signatureLine} />
          </View>
        </View>
        <View fixed style={[styles.footer, { flexDirection }]}>
          {line("Atmen | أطمن", styles.small)}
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
