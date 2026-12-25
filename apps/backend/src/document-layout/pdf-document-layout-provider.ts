import { EXTRACTION_LIMITS } from "../config/extraction-limits.js";
import { AppError } from "../errors/app-error.js";
import { ERROR_CODES } from "../errors/error-codes.js";
import { createPdfTextExtractor } from "../extraction/pdf-text-extractor.js";
import type { PdfTextExtractor } from "../extraction/extraction-types.js";
import {
  groupLinesIntoBlocks,
  type PdfBlockLine,
  type PdfTextLine,
} from "../extraction/pdf-text-lines.js";
import {
  DOCUMENT_LAYOUT_LIMITS,
  type DocumentLayoutLine,
  type DocumentLayoutProvider,
  type DocumentLayoutRequest,
  type DocumentLayoutResult,
  type DocumentLayoutSpan,
  type DocumentLayoutTextBlock,
} from "./document-layout-types.js";

export interface PdfDocumentLayoutProviderOptions {
  readonly pdfTextExtractor?: PdfTextExtractor;
}

const CELL_SEPARATOR = "   ";

const regionsOf = (lines: readonly PdfBlockLine[]): DocumentLayoutTextBlock["regions"] => {
  const pageNumber = lines[0]?.pageNumber ?? 1;
  const location = { kind: "page" as const, pageNumber };
  const points = lines.flatMap((line) => line.boundingPolygon ?? []);
  if (points.length === 0) return [{ location }];
  const [left, right] = [
    Math.min(...points.map((point) => point.x)),
    Math.max(...points.map((point) => point.x)),
  ];
  const [top, bottom] = [
    Math.min(...points.map((point) => point.y)),
    Math.max(...points.map((point) => point.y)),
  ];
  return [
    {
      boundingPolygon: [
        { x: left, y: top },
        { x: right, y: top },
        { x: right, y: bottom },
        { x: left, y: bottom },
      ],
      location,
    },
  ];
};

const layoutFromLines = (
  textLines: readonly PdfTextLine[],
): Pick<DocumentLayoutResult, "content" | "lines" | "paragraphs"> => {
  const spans = new Map<string, DocumentLayoutSpan>();
  const lines: DocumentLayoutLine[] = [];
  let content = "";
  let pageNumber = textLines[0]?.pageNumber ?? 1;

  for (const [lineIndex, line] of textLines.entries()) {
    if (line.pageNumber !== pageNumber) {
      pageNumber = line.pageNumber;
      content += `\n\n--- Page ${String(pageNumber)} ---\n\n`;
    } else if (lineIndex > 0) {
      content += "\n";
    }

    const lineOffset = content.length;
    const segments = line.segments.map((segment, segmentIndex) => {
      if (segmentIndex > 0) content += CELL_SEPARATOR;
      const span = { length: segment.text.length, offset: content.length };
      spans.set(`${String(lineIndex)}:${String(segmentIndex)}`, span);
      content += segment.text;
      return {
        content: segment.text,
        regions: regionsOf([{ ...segment, lineIndex, pageNumber, segmentIndex }]),
        spans: [span],
      };
    });
    lines.push({
      content: content.slice(lineOffset),
      regions: segments.flatMap((segment) => segment.regions),
      segments,
      spans: [{ length: content.length - lineOffset, offset: lineOffset }],
    });
  }

  const paragraphs = groupLinesIntoBlocks(textLines).map((block) => ({
    content: block.map((line) => line.text).join("\n"),
    regions: regionsOf(block),
    spans: block.flatMap((line) => {
      const span = spans.get(`${String(line.lineIndex)}:${String(line.segmentIndex)}`);
      return span === undefined ? [] : [span];
    }),
  }));

  return { content, lines, paragraphs };
};

export const createPdfDocumentLayoutProvider = ({
  pdfTextExtractor = createPdfTextExtractor(),
}: PdfDocumentLayoutProviderOptions = {}): DocumentLayoutProvider => ({
  analyze: async (request: DocumentLayoutRequest): Promise<DocumentLayoutResult> => {
    if (request.sourceFormat !== "pdf") {
      throw new AppError({
        code: ERROR_CODES.DOCUMENT_FORMAT_UNSUPPORTED,
        message: "The local layout provider supports PDF documents only.",
        status: 415,
      });
    }

    const extracted = await pdfTextExtractor.extract(request.bytes, {
      maxInputCharacters: DOCUMENT_LAYOUT_LIMITS.maxContentCharacters,
      maxPages: EXTRACTION_LIMITS.maxPages,
      minExtractedNonWhitespaceCharacters: EXTRACTION_LIMITS.minExtractedNonWhitespaceCharacters,
      ...(request.signal === undefined ? {} : { signal: request.signal }),
      timeoutMs: EXTRACTION_LIMITS.pdfParseTimeoutMs,
    });

    if (extracted.lines !== undefined) {
      return {
        ...layoutFromLines(extracted.lines),
        contentUnit: "page",
        contentUnitCount: extracted.pageCount,
        provider: "pdfjs",
        sourceFormat: "pdf",
        tables: [],
      };
    }

    return {
      content: extracted.text,
      contentUnit: "page",
      contentUnitCount: extracted.pageCount,
      paragraphs: [
        {
          content: extracted.text,
          regions: [{ location: { kind: "page", pageNumber: 1 } }],
          spans: [{ length: extracted.text.length, offset: 0 }],
        },
      ],
      provider: "pdfjs",
      sourceFormat: "pdf",
      tables: [],
    };
  },
});
