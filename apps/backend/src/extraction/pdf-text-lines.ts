import type { GenericBoundingPoint } from "@docella/schemas";

export interface PdfTextSegment {
  readonly boundingPolygon?: readonly GenericBoundingPoint[];
  readonly text: string;
}

export interface PdfTextLine {
  readonly pageNumber: number;
  readonly segments: readonly PdfTextSegment[];
}

export interface PdfViewportLike {
  readonly height: number;
  readonly transform: readonly number[];
  readonly width: number;
}

interface PlacedItem {
  readonly baseline: number;
  readonly height: number;
  readonly left: number;
  readonly right: number;
  readonly text: string;
}

export const UNREADABLE_GLYPH = "\uFFFD";

// All sizes are multiples of the text height.
const SAME_LINE = 0.4;
const WORD_GAP = 0.12;
const CELL_GAP = 0.9;
const BLOCK_LINE_GAP = 1.9;
const DESCENDER = 0.25;
// Half letters in Indic scripts can be reported with no width at all.
const UNKNOWN_WIDTH = 0.65;

const unnamedGlyphs = new RegExp(String.fromCharCode(0), "g");
const controlCharacters = new RegExp(
  `[${String.fromCharCode(1)}-${String.fromCharCode(31)}${String.fromCharCode(127)}]`,
  "g",
);

const cleanText = (value: string): string =>
  value.replace(unnamedGlyphs, UNREADABLE_GLYPH).replace(controlCharacters, " ");

const placeItem = (item: unknown, viewport: PdfViewportLike): PlacedItem | undefined => {
  const { height, str, transform, width } = item as {
    readonly height?: unknown;
    readonly str?: unknown;
    readonly transform?: unknown;
    readonly width?: unknown;
  };
  if (typeof str !== "string" || str.trim().length === 0) return undefined;
  if (typeof width !== "number" || typeof height !== "number" || !Array.isArray(transform)) {
    return undefined;
  }

  const [x, y] = [Number(transform[4]), Number(transform[5])];
  const [a = 1, b = 0, c = 0, d = 1, e = 0, f = 0] = viewport.transform;
  const left = a * x + c * y + e;
  const baseline = b * x + d * y + f;
  if (!Number.isFinite(left) || !Number.isFinite(baseline)) return undefined;

  const textHeight = height > 0 ? height : 10;
  return {
    baseline,
    height: textHeight,
    left,
    right: left + (width > 0 ? width : textHeight * UNKNOWN_WIDTH),
    text: cleanText(str),
  };
};

const clampFraction = (value: number): number => Math.min(1, Math.max(0, value));

const boxOf = (
  items: readonly PlacedItem[],
  viewport: PdfViewportLike,
): readonly GenericBoundingPoint[] => {
  const left = clampFraction(Math.min(...items.map((item) => item.left)) / viewport.width);
  const right = clampFraction(Math.max(...items.map((item) => item.right)) / viewport.width);
  const top = clampFraction(
    Math.min(...items.map((item) => item.baseline - item.height)) / viewport.height,
  );
  const bottom = clampFraction(
    Math.max(...items.map((item) => item.baseline + item.height * DESCENDER)) / viewport.height,
  );
  return [
    { x: left, y: top },
    { x: right, y: top },
    { x: right, y: bottom },
    { x: left, y: bottom },
  ];
};

const joinItems = (items: readonly PlacedItem[]): string => {
  let text = "";
  let previous: PlacedItem | undefined;
  for (const item of items) {
    if (previous !== undefined && item.left - previous.right > item.height * WORD_GAP) text += " ";
    text += item.text;
    previous = item;
  }
  return text.replace(/\s+/gu, " ").trim();
};

const splitIntoCells = (items: readonly PlacedItem[]): readonly (readonly PlacedItem[])[] => {
  const cells: PlacedItem[][] = [];
  let right = Number.NEGATIVE_INFINITY;
  for (const item of [...items].sort((first, second) => first.left - second.left)) {
    const current = cells.at(-1);
    if (current === undefined || item.left - right > item.height * CELL_GAP) cells.push([item]);
    else current.push(item);
    right = Math.max(right, item.right);
  }
  return cells;
};

export const buildPdfTextLines = (
  items: readonly unknown[],
  viewport: PdfViewportLike,
  pageNumber: number,
): readonly PdfTextLine[] => {
  const placed = items
    .map((item) => placeItem(item, viewport))
    .filter((item): item is PlacedItem => item !== undefined)
    .sort((first, second) => first.baseline - second.baseline || first.left - second.left);

  const rows: PlacedItem[][] = [];
  for (const item of placed) {
    const row = rows.at(-1);
    const anchor = row?.[0];
    if (
      row !== undefined &&
      anchor !== undefined &&
      item.baseline - anchor.baseline <= Math.min(anchor.height, item.height) * SAME_LINE
    ) {
      row.push(item);
    } else {
      rows.push([item]);
    }
  }

  return rows.map((row) => ({
    pageNumber,
    segments: splitIntoCells(row).map((cell) => ({
      boundingPolygon: boxOf(cell, viewport),
      text: joinItems(cell),
    })),
  }));
};

interface Edges {
  readonly bottom: number;
  readonly left: number;
  readonly top: number;
}

const edgesOf = (polygon: readonly GenericBoundingPoint[] | undefined): Edges | undefined =>
  polygon === undefined || polygon.length === 0
    ? undefined
    : {
        bottom: Math.max(...polygon.map((point) => point.y)),
        left: Math.min(...polygon.map((point) => point.x)),
        top: Math.min(...polygon.map((point) => point.y)),
      };

export interface PdfBlockLine extends PdfTextSegment {
  readonly lineIndex: number;
  readonly pageNumber: number;
  readonly segmentIndex: number;
}

// Follows a column downwards while its left edge and line spacing hold, so an
// address that wraps stays whole and the column beside it stays out of it.
export const groupLinesIntoBlocks = (
  lines: readonly PdfTextLine[],
): readonly (readonly PdfBlockLine[])[] => {
  const blocks: PdfBlockLine[][] = [];
  // Only blocks that end just above the current line can still grow. Looking through all of
  // them made a page crammed with text take over a minute.
  let open: { readonly block: PdfBlockLine[]; edges: Edges; lineIndex: number }[] = [];
  let pageNumber = 0;
  let tallest = 0;

  for (const [lineIndex, line] of lines.entries()) {
    if (line.pageNumber !== pageNumber) {
      pageNumber = line.pageNumber;
      open = [];
      tallest = 0;
    }
    const placed = line.segments.map((segment) => edgesOf(segment.boundingPolygon));
    tallest = Math.max(
      tallest,
      ...placed.map((edges) => (edges === undefined ? 0 : edges.bottom - edges.top)),
    );
    const highest = Math.min(...placed.map((edges) => edges?.bottom ?? Number.POSITIVE_INFINITY));
    open = open.filter((item) => highest - item.edges.bottom <= tallest * BLOCK_LINE_GAP);

    for (const [segmentIndex, segment] of line.segments.entries()) {
      const entry = { ...segment, lineIndex, pageNumber, segmentIndex };
      const edges = placed[segmentIndex];
      if (edges === undefined) {
        blocks.push([entry]);
        continue;
      }
      const height = edges.bottom - edges.top;
      const owner = [...open]
        .reverse()
        .find(
          (item) =>
            item.lineIndex !== lineIndex &&
            Math.abs(edges.left - item.edges.left) <= height &&
            edges.bottom - item.edges.bottom <= height * BLOCK_LINE_GAP,
        );
      if (owner === undefined) {
        const block = [entry];
        blocks.push(block);
        open.push({ block, edges, lineIndex });
      } else {
        owner.block.push(entry);
        owner.edges = edges;
        owner.lineIndex = lineIndex;
      }
    }
  }
  return blocks;
};
