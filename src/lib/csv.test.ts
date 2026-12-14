import { expect, it } from "vitest";

import { toCsv } from "./csv";

it("quotes every cell and keeps Arabic readable in Excel", () => {
  expect(
    toCsv([
      ["إيجار", 'A "big" one, really'],
      ["two\nlines", -12.5],
    ]),
  ).toBe('﻿"إيجار","A ""big"" one, really"\r\n"two\nlines","-12.5"\r\n');
});

it("doesn't let typed text run as a formula", () => {
  expect(toCsv([["=1+1", "+1", "-1", "@x", "a=1"]])).toBe(
    `﻿"'=1+1","'+1","'-1","'@x","a=1"\r\n`,
  );
});
