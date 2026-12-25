import type { DiscoveredDocumentSchema, GenericValueType } from "@docella/schemas";
import { describe, expect, it } from "vitest";

import type {
  DocumentLayoutLine,
  DocumentLayoutResult,
  DocumentLayoutTextBlock,
} from "../src/document-layout/document-layout-types.js";
import { createGenericGroundingService } from "../src/generic-extraction/generic-grounding-service.js";

type Cell = readonly [text: string, x: number];

const block = (
  text: string,
  x: number,
  y: number,
  pageNumber: number,
): DocumentLayoutTextBlock => ({
  content: text,
  regions: [
    {
      boundingPolygon: [
        { x, y },
        { x: x + 0.1, y },
        { x: x + 0.1, y: y + 0.012 },
        { x, y: y + 0.012 },
      ],
      location: { kind: "page", pageNumber },
    },
  ],
  spans: [],
});

const layoutOf = (
  rows: readonly (readonly Cell[])[],
  pageNumber = 1,
  rowHeight = 0.03,
): DocumentLayoutResult => {
  const lines: DocumentLayoutLine[] = rows.map((cells, index) => {
    const y = 0.1 + index * rowHeight;
    const segments = cells.map(([text, x]) => block(text, x, y, pageNumber));
    return {
      content: cells.map(([text]) => text).join("   "),
      regions: segments.flatMap((segment) => segment.regions),
      segments,
      spans: [],
    };
  });
  return {
    content: lines.map((line) => line.content).join("\n"),
    contentUnit: "page",
    contentUnitCount: 1,
    lines,
    paragraphs: lines.flatMap((line) => line.segments),
    provider: "pdfjs",
    sourceFormat: "pdf",
    tables: [],
  };
};

const groundField = (
  layout: DocumentLayoutResult,
  field: readonly [label: string, valueType: Exclude<GenericValueType, "select">],
  value: string | number,
  otherLabels: readonly string[] = [],
) => {
  const documentSchema: DiscoveredDocumentSchema = {
    documentType: "invoice",
    documentTypeLabel: "Invoice",
    language: "en",
    schemaVersion: 1,
    sections: [
      {
        description: "",
        fields: [field, ...otherLabels.map((label) => [label, "currency"] as const)].map(
          ([label, valueType], index) => ({
            description: "",
            id: `field_${String(index)}`,
            label,
            repeatable: false,
            required: false,
            valueType,
          }),
        ),
        id: "main",
        label: "Main",
      },
    ],
    tables: [],
    title: null,
  };
  const fields = Object.fromEntries([
    ["field_0", value],
    ...otherLabels.map((_label, index) => [`field_${String(index + 1)}`, null]),
  ]) as Record<string, string | number | null>;
  const review = createGenericGroundingService().ground({
    documentSchema,
    inputTruncated: false,
    layout,
    values: { fields, tables: {} },
  }).review.fields.field_0;
  if (review === undefined) throw new Error("Expected a review.");
  return review;
};

describe("label-aware grounding", () => {
  const totals = layoutOf([
    [
      ["Subtotal", 0.6],
      ["10,000.00", 0.8],
    ],
    [
      ["Total Tax", 0.6],
      ["1,800.00", 0.8],
    ],
    [
      ["Total", 0.6],
      ["11,800.00", 0.8],
    ],
  ]);

  it("verifies a value beside its label and points at that value", () => {
    const review = groundField(totals, ["Total", "currency"], 11800);

    expect(review.status).toBe("verified");
    expect(review.evidence).toHaveLength(1);
    expect(review.evidence[0]?.text).toBe("11,800.00");
  });

  it("flags a value that belongs to another label", () => {
    const review = groundField(totals, ["Total", "currency"], 10000);

    expect(review.status).toBe("conflicting");
    expect(review.evidence.map((anchor) => anchor.text)).toContain("11,800.00");
  });

  it("flags a label the document fills in twice with different values", () => {
    const layout = layoutOf([
      [["Invoice Total: 11,800.00", 0.1]],
      [["Remittance slip", 0.1]],
      [["Invoice Total: 12,800.00", 0.1]],
    ]);

    expect(groundField(layout, ["Invoice Total", "currency"], 11800).status).toBe("conflicting");
  });

  it("does not read a neighbouring label's value as its own", () => {
    const layout = layoutOf([
      [
        ["Bonus", 0.1],
        ["Provident Fund", 0.4],
        ["3,600.00", 0.7],
      ],
      [
        ["Paid earlier", 0.1],
        ["500.00", 0.7],
      ],
    ]);

    expect(groundField(layout, ["Bonus", "currency"], 500, ["Provident Fund"]).status).toBe(
      "verified",
    );
  });

  it("reads a value printed under its label", () => {
    const layout = layoutOf(
      [
        [
          ["Issued", 0.1],
          ["Due", 0.4],
        ],
        [
          ["14 Dec 2026", 0.1],
          ["13 Jan 2027", 0.4],
        ],
      ],
      1,
      0.018,
    );

    expect(groundField(layout, ["Issued", "date"], "2026-12-14").status).toBe("verified");
    expect(groundField(layout, ["Issued", "date"], "2027-01-13").status).toBe("conflicting");
  });

  it("asks for review when a date can be read two ways", () => {
    const review = groundField(
      layoutOf([[["Invoice Date: 05/12/2026", 0.1]]]),
      ["Invoice Date", "date"],
      "2026-12-05",
    );

    expect(review.status).toBe("needs_review");
    expect(review.message).toMatch(/day and month/iu);
    expect(review.evidence[0]?.text).toContain("05/12/2026");
  });

  it("says so when the PDF hides some of the characters", () => {
    const review = groundField(
      layoutOf([[["\uFFFDवक्रेता: गुप्ता \uFFFDकराना", 0.1]]]),
      ["विक्रेता", "text"],
      "गुप्ता किराना",
    );

    expect(review.status).toBe("needs_review");
    expect(review.message).toMatch(/could not be read/iu);
    expect(review.evidence).toHaveLength(1);
  });

  it("reads across a two-column table, not down into the next label", () => {
    const layout = layoutOf([
      [
        ["Policy Holder", 0.1],
        ["Suresh Pillai", 0.5],
      ],
      [
        ["Renewal Date", 0.1],
        ["1 February 2027", 0.5],
      ],
    ]);
    const tight = {
      ...layout,
      paragraphs: [
        { content: "Policy Holder\nRenewal Date", regions: [], spans: [] },
        { content: "Suresh Pillai\n1 February 2027", regions: [], spans: [] },
      ],
    };

    expect(groundField(tight, ["Policy Holder", "text"], "Suresh Pillai").status).toBe("verified");
  });

  it("finds a date that wraps onto the next line", () => {
    const layout = layoutOf([[["Your first day will be 18 January", 0.1]], [["2027.", 0.1]]]);
    const wrapped = {
      ...layout,
      paragraphs: [{ content: "Your first day will be 18 January\n2027.", regions: [], spans: [] }],
    };

    expect(groundField(wrapped, ["Joining Date", "date"], "2027-01-18").status).toBe("verified");
  });

  it("still flags values that appear nowhere", () => {
    const review = groundField(totals, ["Total", "currency"], 99999);

    expect(review.status).toBe("needs_review");
  });
});

describe("table row grounding", () => {
  const schema: DiscoveredDocumentSchema = {
    documentType: "invoice",
    documentTypeLabel: "Invoice",
    language: "en",
    schemaVersion: 1,
    sections: [],
    tables: [
      {
        columns: (
          [
            ["item", "text"],
            ["quantity", "number"],
            ["amount", "currency"],
          ] as const
        ).map(([id, valueType]) => ({
          description: "",
          id,
          label: id,
          required: false,
          valueType,
        })),
        description: "",
        id: "items",
        label: "Items",
      },
    ],
    title: null,
  };
  const layout = layoutOf([
    [
      ["Chairs", 0.1],
      ["40", 0.5],
      ["8,000.00", 0.8],
    ],
    [
      ["Desks", 0.1],
      ["15", 0.5],
      ["9,000.00", 0.8],
    ],
  ]);
  const review = (rows: readonly Record<string, string | number | null>[]) =>
    createGenericGroundingService().ground({
      documentSchema: schema,
      inputTruncated: false,
      layout,
      values: { fields: {}, tables: { items: rows } },
    }).review.tables.items;

  it("verifies rows whose cells sit on one line", () => {
    expect(
      review([
        { amount: 8000, item: "Chairs", quantity: 40 },
        { amount: 9000, item: "Desks", quantity: 15 },
      ])?.status,
    ).toBe("verified");
  });

  it("flags real values that were put on the wrong row", () => {
    const result = review([
      { amount: 9000, item: "Chairs", quantity: 40 },
      { amount: 8000, item: "Desks", quantity: 15 },
    ]);

    expect(result?.status).toBe("needs_review");
    expect(result?.message).toMatch(/same row/iu);
  });
});
