import type { DiscoveredDocumentSchema } from "@docella/schemas";
import { describe, expect, it } from "vitest";

import type {
  DocumentLayoutLine,
  DocumentLayoutResult,
} from "../src/document-layout/document-layout-types.js";
import { buildPdfTextLines, groupLinesIntoBlocks } from "../src/extraction/pdf-text-lines.js";
import { createGenericGroundingService } from "../src/generic-extraction/generic-grounding-service.js";

// This work runs on the server's only thread. The limits are far above the normal time, so they
// catch a return to quadratic work without failing on a slow machine.
const LIMIT_MS = 3_000;

const timed = <T>(work: () => T): { readonly milliseconds: number; readonly result: T } => {
  const started = performance.now();
  const result = work();
  return { milliseconds: performance.now() - started, result };
};

const columns = [
  ["item", "text"],
  ["quantity", "number"],
  ["rate", "currency"],
  ["amount", "currency"],
  ["date", "date"],
  ["code", "identifier"],
] as const;

const tableDocument = (rowCount: number) => {
  const rows = Array.from({ length: rowCount }, (_item, index) => ({
    amount: (index + 1) * (15 + index),
    code: `SKU-${String(1000 + index)}`,
    date: `2026-11-${String((index % 28) + 1).padStart(2, "0")}`,
    item: `Steel bolt type ${String(index)}`,
    quantity: index + 1,
    rate: 15 + index,
  }));
  const lines: DocumentLayoutLine[] = rows.map((row, index) => {
    const segments = columns.map(([id]) => ({
      content: String(row[id]),
      regions: [{ location: { kind: "page" as const, pageNumber: 1 + Math.floor(index / 50) } }],
      spans: [],
    }));
    return {
      content: segments.map((segment) => segment.content).join("   "),
      regions: segments.flatMap((segment) => segment.regions),
      segments,
      spans: [],
    };
  });
  const layout: DocumentLayoutResult = {
    content: lines.map((line) => line.content).join("\n"),
    contentUnit: "page",
    contentUnitCount: Math.ceil(rowCount / 50),
    lines,
    paragraphs: lines.flatMap((line) => line.segments),
    provider: "pdfjs",
    sourceFormat: "pdf",
    tables: [],
  };
  const documentSchema: DiscoveredDocumentSchema = {
    documentType: "invoice",
    documentTypeLabel: "Invoice",
    language: "en",
    schemaVersion: 1,
    sections: [],
    tables: [
      {
        columns: columns.map(([id, valueType]) => ({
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
  return { documentSchema, layout, rows };
};

describe("grounding stays fast on large documents", () => {
  it("checks a full 500-row table", () => {
    const { documentSchema, layout, rows } = tableDocument(500);
    const { milliseconds, result } = timed(() =>
      createGenericGroundingService().ground({
        documentSchema,
        inputTruncated: false,
        layout,
        values: { fields: {}, tables: { items: rows } },
      }),
    );

    expect(result.review.tables.items?.status).toBe("verified");
    expect(milliseconds).toBeLessThan(LIMIT_MS);
  });

  it("checks a 500-row table in which every row is wrong", () => {
    const { documentSchema, layout, rows } = tableDocument(500);
    const shifted = rows.map((row, index) => ({
      ...row,
      amount: rows[(index + 1) % rows.length]?.amount ?? 0,
    }));
    const { milliseconds, result } = timed(() =>
      createGenericGroundingService().ground({
        documentSchema,
        inputTruncated: false,
        layout,
        values: { fields: {}, tables: { items: shifted } },
      }),
    );

    expect(result.review.tables.items?.status).toBe("needs_review");
    expect(milliseconds).toBeLessThan(LIMIT_MS);
  });

  it("groups a page crammed with text", () => {
    const viewport = { height: 20_000, transform: [1, 0, 0, -1, 0, 20_000], width: 600 };
    const items = Array.from({ length: 20_000 }, (_item, index) => ({
      height: 8,
      str: `w${String(index)}`,
      transform: [8, 0, 0, 8, (index % 20) * 30, index],
      width: 5,
    }));
    const { milliseconds, result } = timed(() =>
      groupLinesIntoBlocks(buildPdfTextLines(items, viewport, 1)),
    );

    expect(result.flat()).toHaveLength(20_000);
    expect(milliseconds).toBeLessThan(LIMIT_MS);
  });
});
