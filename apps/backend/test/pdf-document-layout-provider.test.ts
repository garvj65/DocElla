import { describe, expect, it } from "vitest";

import { createPdfDocumentLayoutProvider } from "../src/document-layout/pdf-document-layout-provider.js";
import { createTestPdf } from "./support/create-test-pdf.js";

describe("local PDF layout provider", () => {
  it("reports the page each line really comes from", async () => {
    const layout = await createPdfDocumentLayoutProvider().analyze({
      bytes: await createTestPdf(["Invoice No: INV-77", "Payment terms: Net 30 days"]),
      filename: "two-pages.pdf",
      mediaType: "application/pdf",
      sourceFormat: "pdf",
    });
    const terms = layout.paragraphs.find((block) => block.content.includes("Net 30"));

    expect(terms?.content).toBe("Payment terms: Net 30 days");
    expect(terms?.regions[0]?.location).toEqual({ kind: "page", pageNumber: 2 });
    expect(terms?.regions[0]?.boundingPolygon).toHaveLength(4);
    expect(layout.lines).toHaveLength(2);
  });

  it("points every span at the same text in the layout content", async () => {
    const layout = await createPdfDocumentLayoutProvider().analyze({
      bytes: await createTestPdf(["First line here\nSecond line here", "Third line here"]),
      filename: "spans.pdf",
      mediaType: "application/pdf",
      sourceFormat: "pdf",
    });

    for (const line of layout.lines ?? []) {
      const [span] = line.spans;
      expect(layout.content.slice(span?.offset, (span?.offset ?? 0) + (span?.length ?? 0))).toBe(
        line.content,
      );
    }
    expect(layout.content).toContain("--- Page 2 ---");
  });
});
