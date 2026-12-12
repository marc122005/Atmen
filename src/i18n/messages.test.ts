import { createTranslator } from "next-intl";
import { describe, expect, it } from "vitest";

import ar from "../../messages/ar.json";
import en from "../../messages/en.json";

type MessageTree = { [key: string]: string | MessageTree };

const flatten = (tree: MessageTree, prefix = ""): [string, string][] =>
  Object.entries(tree).flatMap(([key, value]) =>
    typeof value === "string"
      ? [[prefix + key, value] as [string, string]]
      : flatten(value, `${prefix}${key}.`),
  );

/** Placeholders and tags a message needs: {count} and <em>. */
const slots = (message: string) =>
  [...message.matchAll(/\{(\w+)(?=[,}])|<(\w+)>/g)]
    .map(([, argument, tag]) => argument ?? tag)
    .sort();

const arabic = new Map(flatten(ar));
const english = new Map(flatten(en));

describe("messages (UI-07)", () => {
  it("has the same keys in Arabic and English", () => {
    expect([...arabic.keys()].sort()).toEqual([...english.keys()].sort());
  });

  it("has no empty message", () => {
    const empty = [...arabic, ...english].filter(([, text]) => !text.trim());
    expect(empty).toEqual([]);
  });

  it.each([...english])("%s uses the same placeholders", (key, message) => {
    expect(new Set(slots(arabic.get(key) ?? ""))).toEqual(
      new Set(slots(message)),
    );
  });

  it("uses the Arabic plural forms with Western digits", () => {
    const t = createTranslator({
      locale: "ar",
      messages: ar,
      namespace: "devUi.formats",
    });
    const forms = [0, 1, 2, 3, 11, 100].map((count) => t("visits", { count }));
    expect(forms).toEqual([
      "مفيش زيارات",
      "زيارة واحدة",
      "زيارتين",
      "3 زيارات",
      "11 زيارة",
      "100 زيارة",
    ]);
  });
});
