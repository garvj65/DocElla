import { describe, expect, it } from "vitest";

import { buildPdfTextLines, groupLinesIntoBlocks } from "../src/extraction/pdf-text-lines.js";

const viewport = { height: 800, transform: [1, 0, 0, -1, 0, 800], width: 600 } as const;

const item = (str: string, x: number, top: number, width: number, height = 10) => ({
  height,
  str,
  transform: [height, 0, 0, height, x, 800 - top],
  width,
});

const texts = (items: readonly unknown[]) =>
  buildPdfTextLines(items, viewport, 1).map((line) => line.segments.map((segment) => segment.text));

describe("PDF text lines", () => {
  it("keeps a row together and splits it into cells at wide gaps", () => {
    expect(
      texts([
        item("Consulting", 50, 100, 50),
        item("2", 300, 100, 6),
        item("5,000.00", 350, 100, 40),
        item("Next row", 50, 130, 40),
      ]),
    ).toEqual([["Consulting", "2", "5,000.00"], ["Next row"]]);
  });

  it("splits cells that sit about one letter apart", () => {
    expect(texts([item("30,000.00", 50, 100, 45), item("Provident Fund", 105, 100, 60)])).toEqual([
      ["30,000.00", "Provident Fund"],
    ]);
  });

  it("joins touching glyph runs without inventing spaces", () => {
    expect(
      texts([item("गु", 50, 100, 6), item("प्ता", 56, 100, 12), item("जी", 72, 100, 8)]),
    ).toEqual([["गुप्ता जी"]]);
  });

  it("keeps a word whole when the PDF gives a joined letter no width", () => {
    expect(
      texts([
        item("गु", 76.2, 100, 5.9, 10.5),
        item("प्", 82.1, 100, 0, 10.5),
        item("ता", 85.3, 100, 8.7, 10.5),
        item("जी", 96.9, 100, 8, 10.5),
      ]),
    ).toEqual([["गुप्ता जी"]]);
  });

  it("orders lines from top to bottom even when the file stores them out of order", () => {
    expect(texts([item("second", 50, 200, 30), item("first", 50, 100, 25)])).toEqual([
      ["first"],
      ["second"],
    ]);
  });

  it("gives each cell a box in page fractions", () => {
    const [line] = buildPdfTextLines([item("Total", 60, 400, 30)], viewport, 3);
    const polygon = line?.segments[0]?.boundingPolygon ?? [];

    expect(line?.pageNumber).toBe(3);
    expect(polygon).toHaveLength(4);
    expect(polygon[0]?.x).toBeCloseTo(0.1);
    expect(polygon[1]?.x).toBeCloseTo(0.15);
    expect(polygon[0]?.y).toBeGreaterThan(0.48);
    expect(polygon[2]?.y).toBeLessThan(0.51);
  });

  it("marks glyphs the PDF cannot name instead of dropping them", () => {
    expect(texts([item("\u0000ब", 50, 100, 8), item("ल", 58, 100, 7)])).toEqual([["\uFFFDबल"]]);
  });

  it("groups wrapped lines of one column and keeps neighbouring columns apart", () => {
    const lines = buildPdfTextLines(
      [
        item("Vendor", 50, 100, 30),
        item("Ship To", 350, 100, 30),
        item("22 Mill Road", 50, 114, 50),
        item("9 Church Street", 350, 114, 60),
        item("Unrelated", 50, 200, 40),
      ],
      viewport,
      1,
    );

    expect(groupLinesIntoBlocks(lines).map((block) => block.map(({ text }) => text))).toEqual([
      ["Vendor", "22 Mill Road"],
      ["Ship To", "9 Church Street"],
      ["Unrelated"],
    ]);
  });
});
