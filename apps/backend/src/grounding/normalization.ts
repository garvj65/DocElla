const CURRENCY_CODES = new Set([
  "AED",
  "AUD",
  "CAD",
  "CHF",
  "CNY",
  "EUR",
  "GBP",
  "HKD",
  "INR",
  "JPY",
  "NZD",
  "SGD",
  "USD",
]);

const MONTHS = [
  ["january", "jan"],
  ["february", "feb"],
  ["march", "mar"],
  ["april", "apr"],
  ["may", "may"],
  ["june", "jun"],
  ["july", "jul"],
  ["august", "aug"],
  ["september", "sep"],
  ["october", "oct"],
  ["november", "nov"],
  ["december", "dec"],
] as const;

const HINDI_MONTHS: readonly (readonly string[])[] = [
  ["जनवरी"],
  ["फरवरी", "फ़रवरी"],
  ["मार्च"],
  ["अप्रैल"],
  ["मई"],
  ["जून"],
  ["जुलाई"],
  ["अगस्त"],
  ["सितंबर", "सितम्बर"],
  ["अक्टूबर", "अक्तूबर"],
  ["नवंबर", "नवम्बर"],
  ["दिसंबर", "दिसम्बर"],
];

// Devanagari, Bengali, Gurmukhi, Gujarati, Odia, Tamil, Telugu, Kannada, Malayalam.
const INDIC_ZEROES = [0x966, 0x9e6, 0xa66, 0xae6, 0xb66, 0xbe6, 0xc66, 0xce6, 0xd66] as const;

export const toAsciiDigits = (value: string): string =>
  value.replace(/\p{Nd}/gu, (digit) => {
    const codePoint = digit.codePointAt(0) ?? 0;
    const zero = INDIC_ZEROES.find((start) => codePoint >= start && codePoint < start + 10);
    return zero === undefined ? digit : String(codePoint - zero);
  });

export const normalizeMinimal = (value: string): string =>
  value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/\u00a0/g, " ")
    .replace(/\r\n?/g, "\n")
    .replace(/\s+/g, " ")
    .trim();

export const normalizeSearch = (value: string): string =>
  toAsciiDigits(value)
    .normalize("NFKD")
    // Accents on Latin letters only. In Indic scripts a mark is a vowel, and removing it
    // turns one word into another.
    .replace(/[\u0300-\u036f]/gu, "")
    .replace(/[\u2018\u2019\u201a\u201b]/g, "'")
    .replace(/[\u201c\u201d\u201e\u201f]/g, '"')
    .replace(/[\u2010-\u2015\u2212]/g, "-")
    .toLowerCase()
    .replace(/[\p{P}\p{S}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

export const tokenizeSearch = (value: string): readonly string[] =>
  normalizeSearch(value).split(" ").filter(Boolean);

export const normalizeEmail = (value: string): string =>
  value.normalize("NFKC").toLowerCase().replace(/\s+/g, "");

const EMAIL_SPAN_PATTERN =
  /(?<![A-Za-z0-9._%+-])[A-Za-z0-9_%+-]+(?:\s*\.\s*[A-Za-z0-9_%+-]+)*\s*@\s*[A-Za-z0-9-]+(?:\s*\.\s*[A-Za-z0-9-]+)+(?![A-Za-z0-9._%+-])/g;

export const extractCanonicalEmails = (source: string): readonly string[] => {
  const matches = source.match(EMAIL_SPAN_PATTERN) ?? [];
  return [...new Set(matches.map(normalizeEmail))];
};

export const digitsOnly = (value: string): string => toAsciiDigits(value).replace(/\D/g, "");

export const extractPhoneDigitSequences = (source: string): readonly string[] => {
  const matches = source.match(/\+?[\d][\d\s().-]{5,}\d/g) ?? [];
  return matches.map(digitsOnly).filter((value) => value.length > 0);
};

export interface ParsedIsoDate {
  readonly year: number;
  readonly month: number;
  readonly day: number;
}

const isLeapYear = (year: number): boolean =>
  year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);

export const parseIsoDate = (value: string): ParsedIsoDate | undefined => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (match === null) {
    return undefined;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const daysInMonth = [31, isLeapYear(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][
    month - 1
  ];

  if (month < 1 || month > 12 || day < 1 || day > (daysInMonth ?? 0)) {
    return undefined;
  }

  return { day, month, year };
};

const pad2 = (value: number): string => value.toString().padStart(2, "0");

const capitalize = (value: string): string => `${value[0]?.toUpperCase() ?? ""}${value.slice(1)}`;

export const buildDateCandidates = ({ day, month, year }: ParsedIsoDate): readonly string[] => {
  const monthNames = MONTHS[month - 1];
  if (monthNames === undefined) {
    return [];
  }
  const [fullMonthRaw, shortMonthRaw] = monthNames;
  const fullMonth = capitalize(fullMonthRaw);
  const shortMonth = capitalize(shortMonthRaw);
  const yyyy = String(year);

  const ordinalSuffix =
    day % 10 === 1 && day % 100 !== 11
      ? "st"
      : day % 10 === 2 && day % 100 !== 12
        ? "nd"
        : day % 10 === 3 && day % 100 !== 13
          ? "rd"
          : "th";
  const d = String(day);
  const dd = pad2(day);
  const mm = pad2(month);
  const ordinal = `${String(day)}${ordinalSuffix}`;
  const candidates = [
    `${yyyy}-${mm}-${dd}`,
    `${yyyy}/${mm}/${dd}`,
    `${yyyy}.${mm}.${dd}`,
    `${d} ${fullMonth} ${yyyy}`,
    `${dd} ${fullMonth} ${yyyy}`,
    `${fullMonth} ${d} ${yyyy}`,
    `${fullMonth} ${dd} ${yyyy}`,
    `${d} ${shortMonth} ${yyyy}`,
    `${dd} ${shortMonth} ${yyyy}`,
    `${shortMonth} ${d} ${yyyy}`,
    `${shortMonth} ${dd} ${yyyy}`,
    `${fullMonth} ${ordinal} ${yyyy}`,
    `${ordinal} ${fullMonth} ${yyyy}`,
  ];

  if (day > 12) {
    candidates.push(
      `${dd}/${mm}/${yyyy}`,
      `${mm}/${dd}/${yyyy}`,
      `${dd}-${mm}-${yyyy}`,
      `${mm}-${dd}-${yyyy}`,
    );
  }

  return candidates;
};

const stripCurrencyAffixes = (value: string): string => {
  const tokens = value.trim().split(/\s+/).filter(Boolean);
  return tokens
    .filter((token) => !CURRENCY_CODES.has(token.toUpperCase()))
    .join(" ")
    .replace(/[$\u20ac\u00a3\u00a5\u20b9]/g, "");
};

export const canonicalizeNumber = (value: unknown): number | undefined => {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : undefined;
  }
  if (typeof value !== "string") {
    return undefined;
  }

  const trimmed = stripCurrencyAffixes(value);
  const negative = /^\(.*\)$/.test(trimmed);
  const unsigned = trimmed.replace(/[()]/g, "").replace(/[,\s]/g, "");
  if (!/^[+-]?\d+(?:\.\d+)?$/.test(unsigned)) {
    return undefined;
  }

  const parsed = Number(unsigned);
  if (!Number.isFinite(parsed)) {
    return undefined;
  }

  return negative ? -Math.abs(parsed) : parsed;
};

const currencyWords = new RegExp(
  `(?<!\\p{L})(?:Rs\\.?|${[...CURRENCY_CODES].join("|")})(?!\\p{L})`,
  "giu",
);

// Skips digits inside identifiers (GSTIN 29AAK...), dates and ranges.
const NUMERIC_MENTION =
  /(?<![\p{L}\p{N}.,/-])(\()?([+\-\u2212])?(\d(?:[\d,.\u00a0\u202f]*\d)?)(\))?(?![\d]|\p{L}{4}|[/.-]\d)/gu;

const parseGroupedNumber = (token: string): number | undefined => {
  const compact = token.replace(/[\u00a0\u202f]/g, "");
  if (/^\d+(?:\.\d+)?$/.test(compact)) return Number(compact);
  if (/^\d{1,3}(?:,\d{2,3})*,\d{3}(?:\.\d+)?$/.test(compact)) {
    return Number(compact.replace(/,/g, ""));
  }
  if (/^\d+,\d{1,2}$/.test(compact) || /^\d{1,3}(?:\.\d{3})+,\d{1,2}$/.test(compact)) {
    return Number(compact.replace(/\./g, "").replace(",", "."));
  }
  if (/^\d{1,3}(?:\.\d{3}){2,}$/.test(compact)) return Number(compact.replace(/\./g, ""));
  return undefined;
};

export const extractNumericMentions = (source: string): readonly number[] => {
  const text = toAsciiDigits(source).replace(currencyWords, (word) => " ".repeat(word.length));
  return [...text.matchAll(NUMERIC_MENTION)].flatMap(([, open, sign, token, close]) => {
    const parsed = parseGroupedNumber(token ?? "");
    if (parsed === undefined) return [];
    const negative = (open !== undefined && close !== undefined) || (sign ?? "+") !== "+";
    return [negative ? -parsed : parsed];
  });
};

export type NumericDateOrder = "dmy" | "mdy";

export interface DateMention {
  // One entry when the date can be read one way, two when day and month are interchangeable.
  readonly iso: readonly string[];
}

const monthNumbers = new Map<string, number>(
  MONTHS.flatMap((names, index) => [
    ...names.map((name) => [name, index + 1] as const),
    ...(HINDI_MONTHS[index] ?? []).map((name) => [name.normalize("NFKD"), index + 1] as const),
  ]).concat([["sept", 9]]),
);

const DATE_MENTION =
  /(?<![\p{L}\p{N}])(?:(?<y1>\d{4})[-/.](?<m1>\d{1,2})[-/.](?<d1>\d{1,2})|(?<a>\d{1,2})[-/.](?<b>\d{1,2})[-/.](?<y2>\d{4})|(?<d3>\d{1,2})(?:st|nd|rd|th)?[\s.-]+(?<w3>\p{L}[\p{L}\p{M}]{2,})[\s.,-]+(?<y3>\d{4})|(?<w4>\p{L}[\p{L}\p{M}]{2,})[\s.-]+(?<d4>\d{1,2})(?:st|nd|rd|th)?[\s,]+(?<y4>\d{4}))(?![\p{L}\p{N}])/giu;

const toIso = (year: number, month: number, day: number): string | undefined => {
  const iso = `${String(year)}-${pad2(month)}-${pad2(day)}`;
  return parseIsoDate(iso) === undefined ? undefined : iso;
};

export const parseDateMentions = (
  source: string,
  order?: NumericDateOrder,
): readonly DateMention[] =>
  [...toAsciiDigits(source).normalize("NFKD").matchAll(DATE_MENTION)].flatMap(({ groups = {} }) => {
    const { a, b, d1, d3, d4, m1, w3, w4, y1, y2, y3, y4 } = groups;
    let readings: readonly (string | undefined)[];
    if (y1 !== undefined) {
      readings = [toIso(Number(y1), Number(m1), Number(d1))];
    } else if (y2 !== undefined) {
      const dayFirst = toIso(Number(y2), Number(b), Number(a));
      const monthFirst = toIso(Number(y2), Number(a), Number(b));
      readings =
        order === "dmy" ? [dayFirst] : order === "mdy" ? [monthFirst] : [dayFirst, monthFirst];
    } else {
      const month = monthNumbers.get((w3 ?? w4 ?? "").toLowerCase());
      readings = month === undefined ? [] : [toIso(Number(y3 ?? y4), month, Number(d3 ?? d4))];
    }
    const iso = [...new Set(readings.filter((item): item is string => item !== undefined))];
    return iso.length === 0 ? [] : [{ iso }];
  });

export const inferNumericDateOrder = (source: string): NumericDateOrder | undefined => {
  let dayFirst = false;
  let monthFirst = false;
  for (const { groups = {} } of toAsciiDigits(source).matchAll(DATE_MENTION)) {
    if (groups.y2 === undefined) continue;
    dayFirst ||= Number(groups.a) > 12 && Number(groups.b) <= 12;
    monthFirst ||= Number(groups.b) > 12 && Number(groups.a) <= 12;
  }
  if (dayFirst === monthFirst) return undefined;
  return dayFirst ? "dmy" : "mdy";
};

export const numbersMatch = (actual: number, expected: number): boolean =>
  Math.abs(actual - expected) <= Math.max(1e-9, Math.abs(expected) * 1e-9);
