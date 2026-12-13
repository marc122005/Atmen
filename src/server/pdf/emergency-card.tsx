import "server-only";

import {
  Document,
  Page,
  Path,
  renderToBuffer,
  StyleSheet,
  Svg,
  Text,
  type TextProps,
  View,
} from "@react-pdf/renderer";
import { createTranslator } from "next-intl";

import { type Locale, TEXT_DIRECTION } from "~/i18n/config";
import { formatDate, formatPhone } from "~/lib/format";
import { getDirection } from "~/lib/text-direction";
import { QrPath } from "~/server/pdf/qr-path";
import {
  loadPrintable,
  loadShorten,
  PDF_FONTS,
  type Printable,
  type Shorten,
} from "~/server/pdf/text";
import type { FinishedCard } from "~/server/services/emergency-card";
import ar from "../../../messages/ar.json";
import en from "../../../messages/en.json";

const MESSAGES = { ar, en };
const POINTS_PER_MM = 72 / 25.4;
/** A bank card (ISO 7810 ID-1), so it fits a wallet. */
const SIZE: [number, number] = [85.6 * POINTS_PER_MM, 54 * POINTS_PER_MM];
const PADDING = 12;
/** 30 mm, which a phone reads easily. The empty space around it is needed too. */
const QR_SIZE = 30 * POINTS_PER_MM;
/** What fits. If there is more, the card says so. */
const MAX_ALLERGIES = 3;
const MAX_MEDICINES = 4;
const MAX_CONTACTS = 2;

/** Only black and grey, so it also prints well (UI-14). */
const styles = StyleSheet.create({
  page: { padding: PADDING, fontFamily: PDF_FONTS, color: "black" },
  // With `wrap={false}` a page is as high as what is on it, and this keeps a side from being too small.
  side: { minHeight: SIZE[1] - 2 * PADDING, gap: 3 },
  text: { fontSize: 7, lineHeight: 1.35 },
  bold: { fontWeight: 700 },
  muted: { color: "dimgray" },
  title: { fontSize: 8, fontWeight: 700 },
  name: { fontSize: 10, fontWeight: 700 },
  large: { fontSize: 11, fontWeight: 700 },
});
/** How wide each part is, so that text of any length can be made to fit. */
const LABEL_WIDTH = 58;
const VALUE_WIDTH = SIZE[0] - 2 * PADDING - LABEL_WIDTH - 5;
const BESIDE_QR_WIDTH = SIZE[0] - 2 * PADDING - QR_SIZE - 12;

type Style = Exclude<TextProps["style"], readonly unknown[] | undefined>;
type TextStyle = Style & { fontSize?: number; fontWeight?: number };

export async function renderWalletCard(card: FinishedCard, locale: Locale) {
  const [toPrintable, shorten] = await Promise.all([
    loadPrintable(),
    loadShorten(),
  ]);
  return renderToBuffer(
    <WalletCard {...{ card, locale, toPrintable, shorten }} />,
  );
}

function WalletCard({
  card: { name, dateOfBirth, allergies, medicines, contacts, profile },
  locale,
  toPrintable,
  shorten,
}: {
  card: FinishedCard;
  locale: Locale;
  toPrintable: Printable;
  shorten: Shorten;
}) {
  const t = createTranslator({
    locale,
    messages: MESSAGES[locale],
    namespace: "emergencyCard",
  });
  const isRtl = TEXT_DIRECTION[locale] === "rtl";
  const flexDirection = isRtl ? "row-reverse" : "row";

  /** On the side of the page's language, read in its own direction. */
  const line = (text: string, style: TextStyle = {}, key?: React.Key) => {
    const printable = toPrintable(text);
    return (
      <Text
        key={key}
        style={[
          styles.text,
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
  /** The same for text of any length. Cut with a "…" when it is too long. */
  const fitted = (
    text: string,
    width: number,
    style: TextStyle = {},
    { key, lines = 1 }: { key?: React.Key; lines?: number } = {},
  ) =>
    line(
      shorten(toPrintable(text), {
        width,
        lines,
        fontSize: style.fontSize ?? styles.text.fontSize,
        isBold: style.fontWeight === 700,
      }),
      { ...style, width },
      key,
    );
  const more = (total: number, shown: number) =>
    total > shown &&
    line(t("wallet.more", { count: total - shown }), styles.bold);
  const pair = (label: string, value: React.ReactNode) => (
    <View style={{ flexDirection, gap: 5 }}>
      {line(label, { ...styles.muted, width: LABEL_WIDTH })}
      <View style={{ flex: 1 }}>{value}</View>
    </View>
  );
  const columns = (
    key: React.Key,
    cells: [text: string | null, width: number, style?: TextStyle][],
  ) => (
    <View key={key} style={{ flexDirection, gap: 4 }}>
      {cells.map(([text, width, style], index) =>
        fitted(text ?? "", width, style, { key: index }),
      )}
    </View>
  );
  const none = line(t("none"), styles.bold);

  return (
    <Document title={t("wallet.title")} author="Atmen" language={locale}>
      <Page size={SIZE} style={styles.page} wrap={false}>
        <View style={styles.side}>
          {line(`${t("wallet.title")} · Atmen | أطمن`, styles.title)}
          <View style={{ flexDirection, gap: 12 }}>
            <QrPath value={profile.url}>
              {({ path, cells }) => (
                <Svg
                  viewBox={`0 0 ${cells} ${cells}`}
                  style={{ width: QR_SIZE, height: QR_SIZE }}
                >
                  <Path d={path} fill="black" />
                </Svg>
              )}
            </QrPath>
            <View style={{ flex: 1, gap: 3 }}>
              {fitted(name, BESIDE_QR_WIDTH, styles.name)}
              {line(formatDate(dateOfBirth, locale), styles.muted)}
              <View style={{ flexDirection, alignItems: "center", gap: 5 }}>
                {line(t("bloodType"), styles.muted)}
                {line(
                  profile.bloodType
                    ? t(`bloodTypes.${profile.bloodType}`)
                    : t("notStated"),
                  styles.large,
                )}
              </View>
              <View>
                {line(t("allergies"), styles.muted)}
                {allergies
                  .slice(0, MAX_ALLERGIES)
                  .map(({ id, name }) =>
                    fitted(name, BESIDE_QR_WIDTH, styles.title, { key: id }),
                  )}
                {!allergies.length && none}
                {more(allergies.length, MAX_ALLERGIES)}
              </View>
            </View>
          </View>
          {line(t("wallet.scan"), styles.muted)}
        </View>
      </Page>
      <Page size={SIZE} style={styles.page} wrap={false}>
        <View style={styles.side}>
          <View>
            <View style={{ flexDirection, gap: 5 }}>
              {line(t("medicines"), styles.muted)}
              {more(medicines.length, MAX_MEDICINES)}
            </View>
            {medicines
              .slice(0, MAX_MEDICINES)
              .map(({ id, name, dose, frequency }) =>
                columns(id, [
                  [name, 100, styles.bold],
                  [dose, 45],
                  [frequency, 65],
                ]),
              )}
            {!medicines.length && none}
          </View>
          {pair(
            t("conditions"),
            profile.conditions
              ? fitted(profile.conditions, VALUE_WIDTH, styles.bold, {
                  lines: 2,
                })
              : none,
          )}
          {pair(
            t("resuscitation"),
            line(
              t(`resuscitationStatus.${profile.resuscitationStatus}`),
              styles.bold,
            ),
          )}
          {pair(
            t("organDonor"),
            line(
              t(
                profile.organDonor === null
                  ? "notStated"
                  : `yesNo.${profile.organDonor}`,
              ),
              styles.bold,
            ),
          )}
          {pair(
            t("contacts.short"),
            <>
              {contacts
                .slice(0, MAX_CONTACTS)
                .map(({ id, name, phone, relationship }) =>
                  columns(id, [
                    [formatPhone(phone), 56, styles.bold],
                    [name, 54],
                    [relationship, 36, styles.muted],
                  ]),
                )}
              {!contacts.length && none}
              {more(contacts.length, MAX_CONTACTS)}
            </>,
          )}
        </View>
      </Page>
    </Document>
  );
}
