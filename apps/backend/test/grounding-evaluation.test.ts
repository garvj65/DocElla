import { describe, expect, it } from "vitest";

import { buildWrongValues, summarise } from "../../../evals/grounding-evaluation.mjs";

const field = (id: string, valueType: string) => ({
  description: "",
  id,
  label: id,
  repeatable: false,
  required: false,
  valueType,
});

const evaluationCase = {
  documentSchema: {
    sections: [
      {
        fields: [
          field("total", "currency"),
          field("tax", "currency"),
          field("issued", "date"),
          field("number", "identifier"),
          field("bonus", "currency"),
        ],
      },
    ],
    tables: [],
  },
  expected: {
    fields: { bonus: null, issued: "2026-11-18", number: "INV-7", tax: 180, total: 1180 },
    tables: {},
  },
};

describe("grounding evaluation", () => {
  it("never produces a wrong value that equals the right one", () => {
    const wrong = buildWrongValues(evaluationCase);

    expect(wrong.length).toBeGreaterThan(0);
    for (const item of wrong) {
      expect(item.value).not.toEqual(
        evaluationCase.expected.fields[item.fieldId as keyof typeof evaluationCase.expected.fields],
      );
    }
  });

  it("covers altered, swapped, and invented values", () => {
    const wrong = buildWrongValues(evaluationCase);

    expect(wrong).toContainEqual({ fieldId: "total", kind: "swapped", value: 180 });
    expect(wrong.some((item) => item.kind === "altered" && item.fieldId === "issued")).toBe(true);
    expect(wrong.filter((item) => item.kind === "invented").map((item) => item.fieldId)).toEqual([
      "bonus",
    ]);
  });

  it("counts only a verified status as accepted", () => {
    expect(
      summarise([
        { kind: "correct", status: "verified" },
        { kind: "correct", status: "needs_review" },
        { kind: "swapped", status: "verified" },
        { kind: "swapped", status: "conflicting" },
      ]),
    ).toEqual({
      correct: { good: 1, total: 2 },
      swapped: { good: 1, total: 2 },
    });
  });
});
