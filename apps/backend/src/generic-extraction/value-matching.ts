import type { DiscoveredField, GenericScalarValue } from "@docella/schemas";

import { UNREADABLE_GLYPH } from "../extraction/pdf-text-lines.js";
import {
  canonicalizeNumber,
  digitsOnly,
  extractCanonicalEmails,
  extractNumericMentions,
  extractPhoneDigitSequences,
  normalizeEmail,
  normalizeSearch,
  numbersMatch,
  parseDateMentions,
  toAsciiDigits,
  type DateMention,
  type NumericDateOrder,
} from "../grounding/normalization.js";

// "ambiguous": the date fits only one of two readings.
// "partial": it fits, but the PDF hides some of the characters.
export type MatchQuality = "exact" | "ambiguous" | "partial" | "none";

type ValueType = DiscoveredField["valueType"];

// One piece of document text, read once per kind and then reused. A long table compares every
// value with many pieces, and reading the text again each time made that take minutes.
export class SourceText {
  readonly #order: NumericDateOrder | undefined;
  #dates: readonly DateMention[] | undefined;
  #digits: string | undefined;
  #emails: readonly string[] | undefined;
  #numbers: readonly number[] | undefined;
  #search: string | undefined;

  public constructor(
    public readonly text: string,
    order: NumericDateOrder | undefined,
  ) {
    this.#order = order;
  }

  public get dates(): readonly DateMention[] {
    return (this.#dates ??= parseDateMentions(this.text, this.#order));
  }

  public get digits(): string {
    return (this.#digits ??= digitsOnly(this.text));
  }

  public get emails(): readonly string[] {
    return (this.#emails ??= extractCanonicalEmails(this.text));
  }

  public get numbers(): readonly number[] {
    return (this.#numbers ??= extractNumericMentions(this.text));
  }

  public get search(): string {
    return (this.#search ??= padded(normalizeSearch(this.text)));
  }
}

export type ValueMatcher = (source: SourceText) => MatchQuality;

const padded = (value: string): string => ` ${value} `;

const skeleton = (value: string): string =>
  normalizeSearch(value.replaceAll(UNREADABLE_GLYPH, "")).replace(/\p{Mark}/gu, "");

const isSubsequence = (part: string, whole: string): boolean => {
  let position = 0;
  for (const character of part) {
    position = whole.indexOf(character, position) + 1;
    if (position === 0) return false;
  }
  return true;
};

const LETTERS_PER_GLYPH = 2;

// One missing glyph can stand for a vowel sign or a joined pair of letters. The characters
// that did survive must all be in the expected word, in order.
const fitsDamagedWord = (expected: string, damaged: string): boolean => {
  const survived = skeleton(damaged);
  const missing = expected.length - survived.length;
  const allowance = (damaged.split(UNREADABLE_GLYPH).length - 1) * LETTERS_PER_GLYPH;
  return (
    survived.length > 0 && missing >= 0 && missing <= allowance && isSubsequence(survived, expected)
  );
};

const fitsDamagedText = (value: string, source: string): boolean => {
  const expected = skeleton(value).split(" ").filter(Boolean);
  const words = source
    .split(/[^\p{L}\p{M}\p{N}\uFFFD]+/u)
    .filter((word) => word.replaceAll(UNREADABLE_GLYPH, "").length > 0);
  return (
    expected.length > 0 &&
    words.some((_word, start) =>
      expected.every((token, offset) => {
        const word = words[start + offset];
        return word !== undefined && (skeleton(word) === token || fitsDamagedWord(token, word));
      }),
    )
  );
};

const textMatcher = (value: string): ValueMatcher => {
  const expected = normalizeSearch(value);
  if (expected.length === 0) return () => "none";
  const wanted = padded(expected);
  return (source) => {
    if (source.search.includes(wanted)) return "exact";
    return source.text.includes(UNREADABLE_GLYPH) && fitsDamagedText(value, source.text)
      ? "partial"
      : "none";
  };
};

const booleanMatcher = (value: GenericScalarValue): ValueMatcher => {
  if (typeof value !== "boolean") return () => "none";
  const words = (value ? ["true", "yes", "checked"] : ["false", "no", "unchecked"]).map(padded);
  return (source) => toQuality(words.some((word) => source.search.includes(word)));
};

const dateMatcher = (value: string): ValueMatcher => {
  const [year = "", , day = ""] = value.split("-");
  return (source) => {
    const mention = source.dates.find(({ iso }) => iso.includes(value));
    if (mention !== undefined) return mention.iso.length === 1 ? "exact" : "ambiguous";
    if (!source.text.includes(UNREADABLE_GLYPH)) return "none";
    const numbers: readonly string[] = toAsciiDigits(source.text).match(/\d+/gu) ?? [];
    return numbers.includes(year) && numbers.some((number) => Number(number) === Number(day))
      ? "partial"
      : "none";
  };
};

const toQuality = (matches: boolean): MatchQuality => (matches ? "exact" : "none");

export const createValueMatcher = (
  valueType: ValueType,
  value: GenericScalarValue,
): ValueMatcher => {
  switch (valueType) {
    case "email": {
      const expected = normalizeEmail(String(value));
      return (source) => toQuality(source.emails.includes(expected));
    }
    case "phone": {
      const expected = digitsOnly(String(value));
      return (source) => toQuality(expected.length >= 7 && source.digits.includes(expected));
    }
    case "date":
      return dateMatcher(String(value));
    case "number":
    case "currency": {
      const expected = canonicalizeNumber(value);
      if (expected === undefined) return () => "none";
      return (source) =>
        toQuality(source.numbers.some((mention) => numbersMatch(mention, expected)));
    }
    case "boolean":
      return booleanMatcher(value);
    case "text":
    case "long_text":
    case "address":
    case "identifier":
    case "select":
      return textMatcher(String(value));
  }
};

export const matchValue = (
  valueType: ValueType,
  value: GenericScalarValue,
  source: string,
  order: NumericDateOrder | undefined,
): MatchQuality => createValueMatcher(valueType, value)(new SourceText(source, order));

// Could this text hold a value of the given type at all?
export const holdsValueOfType = (valueType: ValueType, source: string): boolean => {
  switch (valueType) {
    case "email":
      return extractCanonicalEmails(source).length > 0;
    case "phone":
      return extractPhoneDigitSequences(toAsciiDigits(source)).some((item) => item.length >= 7);
    case "date":
      return parseDateMentions(source).length > 0;
    case "number":
    case "currency":
      return extractNumericMentions(source).length > 0;
    case "identifier":
      return /\p{Nd}/u.test(source);
    case "boolean":
      return false;
    case "text":
    case "long_text":
    case "address":
    case "select":
      return /\p{L}{2}/u.test(source);
  }
};

export const isWrappingType = (valueType: ValueType): boolean =>
  valueType === "text" ||
  valueType === "long_text" ||
  valueType === "address" ||
  valueType === "select";

export const isQuantity = (valueType: ValueType): boolean =>
  valueType === "number" || valueType === "currency";
