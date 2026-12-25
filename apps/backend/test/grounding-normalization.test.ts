import { describe, expect, it } from "vitest";

import {
  buildDateCandidates,
  canonicalizeNumber,
  extractCanonicalEmails,
  extractNumericMentions,
  inferNumericDateOrder,
  normalizeMinimal,
  normalizeSearch,
  parseDateMentions,
  parseIsoDate,
} from "../src/grounding/normalization.js";

describe("grounding normalization", () => {
  it("normalizes minimal text without stripping punctuation", () => {
    expect(normalizeMinimal("  Alex   Morgan ")).toBe("alex morgan");
    expect(normalizeMinimal("INV-1001")).toBe("inv-1001");
  });

  it("normalizes search text across punctuation, diacritics, smart quotes, and dashes", () => {
    expect(normalizeSearch("Acme Services, LLC")).toBe("acme services llc");
    expect(normalizeSearch("Jos\u00e9 \u00c1lvarez")).toBe("jose alvarez");
    expect(normalizeSearch("Alex\u2019s \u201cRole\u201d")).toBe("alex s role");
    expect(normalizeSearch("INV\u20131001")).toBe("inv 1001");
  });

  it("validates strict ISO dates and leap days", () => {
    expect(parseIsoDate("2026-02-29")).toBeUndefined();
    expect(parseIsoDate("2024-02-29")).toEqual({ day: 29, month: 2, year: 2024 });
  });

  it("builds deterministic date candidates", () => {
    const parsed = parseIsoDate("2026-07-19");
    if (parsed === undefined) {
      throw new Error("Expected valid date.");
    }
    const ambiguous = parseIsoDate("2026-03-04");
    if (ambiguous === undefined) {
      throw new Error("Expected valid date.");
    }

    expect(buildDateCandidates(parsed)).toContain("July 19th 2026");
    expect(buildDateCandidates(parsed)).toContain("19/07/2026");
    expect(buildDateCandidates(ambiguous)).not.toContain("04/03/2026");
  });

  it("canonicalizes supported numeric forms", () => {
    expect(canonicalizeNumber("\u20b9 75,000")).toBe(75000);
    expect(canonicalizeNumber("USD 75000")).toBe(75000);
    expect(canonicalizeNumber("(1,250.50)")).toBe(-1250.5);
    expect(canonicalizeNumber(Number.NaN)).toBeUndefined();
    expect(canonicalizeNumber(Number.POSITIVE_INFINITY)).toBeUndefined();
  });

  it("extracts complete canonical email occurrences", () => {
    expect(
      extractCanonicalEmails(
        "alex@example.test alex @ example . test alex.smith @ example.test alex . smith @ example . test",
      ),
    ).toEqual(["alex@example.test", "alex.smith@example.test"]);
    expect(extractCanonicalEmails("notalex@example.test alex@example.testing")).toEqual([
      "notalex@example.test",
      "alex@example.testing",
    ]);
    expect(extractCanonicalEmails("partial alex@example")).toEqual([]);
  });

  it("does not join neighbouring numbers in a table row", () => {
    expect(extractNumericMentions("Consulting 2 5,000.00 10,000.00")).toEqual([2, 5000, 10000]);
  });

  it("reads the number formats found on Indian and European documents", () => {
    expect(extractNumericMentions("₹ 12,40,000.00")).toEqual([1240000]);
    expect(extractNumericMentions("Rs.500 and 75,000/-")).toEqual([500, 75000]);
    expect(extractNumericMentions("2.450,00 €, 465,50 €")).toEqual([2450, 465.5]);
    expect(extractNumericMentions("₹११,८००")).toEqual([11800]);
    expect(extractNumericMentions("(1,250.50)")).toEqual([-1250.5]);
  });

  it("ignores digits that belong to identifiers and dates", () => {
    expect(extractNumericMentions("GSTIN 29AAKCM4821P1Z6 INV-77 18/11/2026")).toEqual([]);
  });

  it("keeps Hindi vowel signs, which change the word", () => {
    expect(normalizeSearch("राम")).not.toBe(normalizeSearch("रम"));
    expect(normalizeSearch("कुल")).not.toBe(normalizeSearch("कल"));
    expect(normalizeSearch("रसीद ५२७")).toBe(normalizeSearch("रसीद 527"));
  });

  it("reads written and numeric dates", () => {
    expect(parseDateMentions("starts on 15 October 2026")).toEqual([{ iso: ["2026-10-15"] }]);
    expect(parseDateMentions("Nov 3rd, 2026")).toEqual([{ iso: ["2026-11-03"] }]);
    expect(parseDateMentions("१५ दिसंबर २०२६")).toEqual([{ iso: ["2026-12-15"] }]);
    expect(parseDateMentions("2026-02-30")).toEqual([]);
  });

  it("reports both readings of an ambiguous date until the order is known", () => {
    expect(parseDateMentions("05/12/2026")).toEqual([{ iso: ["2026-12-05", "2026-05-12"] }]);
    expect(parseDateMentions("05/12/2026", "dmy")).toEqual([{ iso: ["2026-12-05"] }]);
    expect(parseDateMentions("05/12/2026", "mdy")).toEqual([{ iso: ["2026-05-12"] }]);
  });

  it("learns the date order only from dates that can be read one way", () => {
    expect(inferNumericDateOrder("05/12/2026 and 20/12/2026")).toBe("dmy");
    expect(inferNumericDateOrder("12/08/2026 and 11/24/2026")).toBe("mdy");
    expect(inferNumericDateOrder("05/12/2026")).toBeUndefined();
    expect(inferNumericDateOrder("20/12/2026 and 11/24/2026")).toBeUndefined();
  });
});
