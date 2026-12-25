import { describe, expect, it } from "vitest";

import { formatReport, judgeExtraction } from "../../../evals/extraction-evaluation.mjs";

const evaluationCase = {
  documentSchema: {
    sections: [
      {
        fields: [
          { id: "total", valueType: "currency" },
          { id: "buyer", valueType: "text" },
          { id: "bonus", valueType: "currency" },
        ],
      },
    ],
    tables: [{ columns: [{ id: "item", valueType: "text" }], id: "items" }],
  },
  expected: {
    fields: { bonus: null, buyer: "Lakeview Guest House", total: 17850 },
    tables: { items: [{ item: "Chairs" }] },
  },
  id: "case-1",
};
const review = (status: string) => ({
  fields: {
    bonus: { status: "missing" },
    buyer: { status: "verified" },
    total: { status },
  },
  tables: { items: { status: "verified" } },
});

describe("live extraction evaluation", () => {
  it("passes when every value is right, ignoring case and spacing in text", () => {
    const verdict = judgeExtraction({
      evaluationCase,
      review: review("verified"),
      values: {
        fields: { bonus: null, buyer: "lakeview  guest house", total: 17850 },
        tables: { items: [{ item: "Chairs" }] },
      },
    });

    expect(verdict).toMatchObject({ right: 4, total: 4, verdict: "pass" });
  });

  it("gives caution when a wrong value was flagged for review", () => {
    const verdict = judgeExtraction({
      evaluationCase,
      review: review("conflicting"),
      values: {
        fields: { bonus: null, buyer: "Lakeview Guest House", total: 17000 },
        tables: { items: [{ item: "Chairs" }] },
      },
    });

    expect(verdict).toMatchObject({ right: 3, total: 4, verdict: "caution" });
  });

  it("fails when a wrong value was marked verified", () => {
    const verdict = judgeExtraction({
      evaluationCase,
      review: review("verified"),
      values: {
        fields: { bonus: null, buyer: "Lakeview Guest House", total: 17000 },
        tables: { items: [{ item: "Chairs" }] },
      },
    });

    expect(verdict.verdict).toBe("fail");
    expect(verdict.mistakes).toEqual([
      { expected: 17850, found: 17000, status: "verified", target: "total" },
    ]);
  });

  it("reports totals and errors without hiding documents that did not run", () => {
    const report = formatReport({
      date: "2026-12-25",
      model: "test-model",
      results: [
        { id: "a", mistakes: [], right: 4, split: "dev", total: 4, verdict: "pass" },
        { error: "timeout", id: "b", split: "holdout" },
      ],
    });

    expect(report).toContain("4 of 4 values right");
    expect(report).toContain("1 document did not finish");
    expect(report).toContain("| b | holdout | error | timeout |");
  });
});
