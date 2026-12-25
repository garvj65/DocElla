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
  type NumericDateOrder,
} from "../grounding/normalization.js";

// "ambiguous": the date fits only one of two readings.
// "partial": it fits, but the PDF hides some of the characters.
export type MatchQuality = "exact" | "ambiguous" | "partial" | "none";

type ValueType = DiscoveredField["valueType"];

const padded = (value: string): string => ` ${value} `;

const skeleton = (value: string): string =>
  normalizeSearch(value.replaceAll(UNREADABLE_GLYPH, "")).replace(/\p{Mark}/gu, "");

export const matchText = (value: string, source: string): MatchQuality => {
  const expected = normalizeSearch(value);
  if (expected.length === 0) return "none";
  if (padded(normalizeSearch(source)).includes(padded(expected))) return "exact";
  if (
    source.includes(UNREADABLE_GLYPH) &&
    padded(skeleton(source)).includes(padded(skeleton(value)))
  ) {
    return "partial";
  }
  return "none";
};

const matchBoolean = (value: boolean, source: string): boolean => {
  const normalized = padded(normalizeSearch(source));
  return (value ? ["true", "yes", "checked"] : ["false", "no", "unchecked"]).some((word) =>
    normalized.includes(padded(word)),
  );
};

const matchDate = (
  value: string,
  source: string,
  order: NumericDateOrder | undefined,
): MatchQuality => {
  const mention = parseDateMentions(source, order).find(({ iso }) => iso.includes(value));
  if (mention === undefined) return "none";
  return mention.iso.length === 1 ? "exact" : "ambiguous";
};

const toQuality = (matches: boolean): MatchQuality => (matches ? "exact" : "none");

export const matchValue = (
  valueType: ValueType,
  value: GenericScalarValue,
  source: string,
  order: NumericDateOrder | undefined,
): MatchQuality => {
  switch (valueType) {
    case "email":
      return toQuality(extractCanonicalEmails(source).includes(normalizeEmail(String(value))));
    case "phone": {
      const expected = digitsOnly(String(value));
      return toQuality(expected.length >= 7 && digitsOnly(source).includes(expected));
    }
    case "date":
      return matchDate(String(value), source, order);
    case "number":
    case "currency": {
      const expected = canonicalizeNumber(value);
      return toQuality(
        expected !== undefined &&
          extractNumericMentions(source).some((mention) => numbersMatch(mention, expected)),
      );
    }
    case "boolean":
      return toQuality(typeof value === "boolean" && matchBoolean(value, source));
    case "text":
    case "long_text":
    case "address":
    case "identifier":
    case "select":
      return matchText(String(value), source);
  }
};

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
