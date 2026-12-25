import {
  GENERIC_DOCUMENT_LIMITS,
  buildGenericDocumentExtractionResultSchema,
  type DiscoveredDocumentSchema,
  type DiscoveredField,
  type GenericDocumentExtractionResult,
  type GenericDocumentWarning,
  type GenericEvidenceAnchor,
  type GenericEvidenceLocation,
  type GenericFieldValue,
  type GenericScalarValue,
  type GenericTableCellValue,
  type GenericTableReview,
  type GenericValueReview,
} from "@docella/schemas";

import type {
  DocumentLayoutRegion,
  DocumentLayoutResult,
} from "../document-layout/document-layout-types.js";
import { inferNumericDateOrder, type NumericDateOrder } from "../grounding/normalization.js";
import type { GenericGroundingService } from "./generic-extraction-types.js";
import { findLabelledAreas, type LabelledArea } from "./label-evidence.js";
import {
  holdsValueOfType,
  isWrappingType,
  matchValue,
  type MatchQuality,
} from "./value-matching.js";

const CONFIDENCE = {
  conflicting: 0.3,
  lowOcr: 0.55,
  missing: 0,
  needsReview: 0.25,
  unclear: 0.6,
  verified: 0.95,
} as const;

interface EvidenceCandidate {
  readonly confidence?: number;
  readonly regions: readonly DocumentLayoutRegion[];
  readonly text: string;
}

interface EvidenceRow {
  readonly cells: readonly EvidenceCandidate[];
  readonly summary: EvidenceCandidate;
}

interface EvidenceIndex {
  // Smallest pieces first: table cells and the cells of each PDF line.
  readonly cells: readonly EvidenceCandidate[];
  readonly dateOrder: NumericDateOrder | undefined;
  readonly layout: DocumentLayoutResult;
  readonly rows: readonly EvidenceRow[];
  // Whole lines and wrapped blocks, for text that runs past one cell.
  readonly wrapped: readonly EvidenceCandidate[];
}

interface MatchedEvidence {
  readonly anchors: readonly GenericEvidenceAnchor[];
  readonly lowOcr: boolean;
  readonly quality: MatchQuality;
}

const roundTwo = (value: number): number => Math.round((value + Number.EPSILON) * 100) / 100;

const defaultLocation = (layout: DocumentLayoutResult): GenericEvidenceLocation => {
  switch (layout.contentUnit) {
    case "page":
      return { kind: "page", pageNumber: 1 };
    case "sheet":
      return { kind: "sheet", sheetName: "Sheet 1" };
    case "slide":
      return { kind: "slide", slideNumber: 1 };
    case "document":
      return { kind: "html" };
  }
};

const toCandidate = (item: {
  readonly confidence?: number;
  readonly content: string;
  readonly regions: readonly DocumentLayoutRegion[];
}): EvidenceCandidate =>
  item.confidence === undefined
    ? { regions: item.regions, text: item.content }
    : { confidence: item.confidence, regions: item.regions, text: item.content };

const buildEvidenceIndex = (layout: DocumentLayoutResult): EvidenceIndex => {
  const lines = layout.lines ?? [];
  const paragraphs = layout.paragraphs.map(toCandidate);
  const rows: EvidenceRow[] = lines.map((line) => ({
    cells: line.segments.map(toCandidate),
    summary: toCandidate(line),
  }));

  for (const table of layout.tables) {
    const byRow = new Map<number, EvidenceCandidate[]>();
    for (const cell of table.cells) {
      byRow.set(cell.rowIndex, [...(byRow.get(cell.rowIndex) ?? []), toCandidate(cell)]);
    }
    for (const cells of byRow.values()) {
      const [first] = cells;
      if (first === undefined) continue;
      rows.push({ cells, summary: { ...first, text: cells.map((cell) => cell.text).join(" ") } });
    }
  }

  const cells = [
    ...(lines.length > 0 ? [] : paragraphs),
    ...rows.flatMap((row) => row.cells),
  ].filter((candidate) => candidate.text.trim().length > 0);

  return {
    cells: cells.length > 0 ? cells : [{ regions: [], text: layout.content }],
    dateOrder: inferNumericDateOrder(layout.content),
    layout,
    rows,
    wrapped: lines.length > 0 ? [...lines.map(toCandidate), ...paragraphs] : [],
  };
};

const anchorFromCandidate = (
  candidate: EvidenceCandidate,
  layout: DocumentLayoutResult,
): GenericEvidenceAnchor => {
  const region = candidate.regions[0];
  const base = {
    location: region?.location ?? defaultLocation(layout),
    text: candidate.text.trim().slice(0, GENERIC_DOCUMENT_LIMITS.maxEvidenceTextLength),
  };
  const withPolygon =
    region?.boundingPolygon === undefined
      ? base
      : { ...base, boundingPolygon: region.boundingPolygon };
  return candidate.confidence === undefined
    ? withPolygon
    : { ...withPolygon, providerConfidence: candidate.confidence };
};

const deduplicateAnchors = (
  anchors: readonly GenericEvidenceAnchor[],
): readonly GenericEvidenceAnchor[] => {
  const unique = new Map<string, GenericEvidenceAnchor>();
  for (const anchor of anchors) {
    unique.set(JSON.stringify(anchor), anchor);
  }
  return [...unique.values()].slice(0, GENERIC_DOCUMENT_LIMITS.maxEvidenceItemsPerValue);
};

const bestQuality = (qualities: readonly MatchQuality[]): MatchQuality =>
  (["exact", "ambiguous", "partial"] as const).find((quality) => qualities.includes(quality)) ??
  "none";

const isLowOcr = (candidate: EvidenceCandidate): boolean =>
  candidate.confidence !== undefined && candidate.confidence < 0.5;

const matchCandidates = (
  field: DiscoveredField,
  value: GenericScalarValue,
  candidates: readonly EvidenceCandidate[],
  index: EvidenceIndex,
): MatchedEvidence => {
  const matches = candidates.map((candidate) => ({
    candidate,
    quality: matchValue(field.valueType, value, candidate.text, index.dateOrder),
  }));
  const quality = bestQuality(matches.map((match) => match.quality));
  const best = matches.filter((match) => match.quality === quality && quality !== "none");
  return {
    anchors: deduplicateAnchors(
      best.map(({ candidate }) => anchorFromCandidate(candidate, index.layout)),
    ),
    lowOcr: best.some(({ candidate }) => isLowOcr(candidate)),
    quality,
  };
};

const matchScalar = (
  field: DiscoveredField,
  value: GenericScalarValue,
  index: EvidenceIndex,
): MatchedEvidence => {
  const direct = matchCandidates(field, value, index.cells, index);
  const canWrap = isWrappingType(field.valueType) || field.valueType === "date";
  if (direct.quality === "exact" || !canWrap) return direct;
  const wrapped = matchCandidates(field, value, index.wrapped, index);
  return bestQuality([direct.quality, wrapped.quality]) === direct.quality ? direct : wrapped;
};

const missingReview = (): GenericValueReview => ({
  confidence: CONFIDENCE.missing,
  evidence: [],
  status: "missing",
});

const isScalarArray = (value: GenericFieldValue): value is readonly GenericScalarValue[] =>
  Array.isArray(value);

const REVIEW_MESSAGES: Readonly<Record<Exclude<MatchQuality, "exact">, string>> = {
  ambiguous: "The source date can be read two ways. Check the day and month.",
  none: "One or more extracted values could not be grounded in source evidence.",
  partial: "Some characters in this part of the PDF could not be read. Compare with the page.",
};

const reviewLabelledValue = (
  field: DiscoveredField,
  value: GenericScalarValue,
  areas: readonly LabelledArea[],
  index: EvidenceIndex,
): GenericValueReview | undefined => {
  const judged = areas.map((area) => ({
    area,
    quality: matchValue(field.valueType, value, area.text, index.dateOrder),
  }));
  const supporting = judged.filter(({ quality }) => quality !== "none");
  const opposing = judged.filter(
    ({ area, quality }) =>
      quality === "none" && area.canContradict && holdsValueOfType(field.valueType, area.text),
  );
  const anchorsOf = (items: typeof judged): readonly GenericEvidenceAnchor[] =>
    deduplicateAnchors(
      items.map(({ area }) => anchorFromCandidate(toCandidate(area.source), index.layout)),
    );

  if (opposing.length > 0) {
    if (supporting.length > 0) {
      return {
        confidence: CONFIDENCE.conflicting,
        evidence: anchorsOf([...supporting, ...opposing]),
        message: `The document shows more than one value for "${field.label}".`,
        status: "conflicting",
      };
    }
    const elsewhere = matchScalar(field, value, index);
    return elsewhere.quality === "none"
      ? {
          confidence: CONFIDENCE.needsReview,
          evidence: anchorsOf(opposing),
          message: `This value is not in the document. "${field.label}" shows something else.`,
          status: "needs_review",
        }
      : {
          confidence: CONFIDENCE.conflicting,
          evidence: anchorsOf(opposing),
          message: `The document shows a different value next to "${field.label}".`,
          status: "conflicting",
        };
  }

  const quality = bestQuality(supporting.map((item) => item.quality));
  if (quality === "none") return undefined;
  const evidence = anchorsOf(supporting.filter((item) => item.quality === quality));
  return quality === "exact"
    ? { confidence: CONFIDENCE.verified, evidence, status: "verified" }
    : {
        confidence: CONFIDENCE.unclear,
        evidence,
        message: REVIEW_MESSAGES[quality],
        status: "needs_review",
      };
};

const reviewValue = (
  field: DiscoveredField,
  value: GenericFieldValue,
  areas: readonly LabelledArea[],
  index: EvidenceIndex,
): GenericValueReview => {
  if (value === null) return missingReview();
  if (!isScalarArray(value)) {
    const labelled = reviewLabelledValue(field, value, areas, index);
    if (labelled !== undefined) return labelled;
  }

  const values = isScalarArray(value) ? value : [value];
  const matches = values.map((item) => matchScalar(field, item, index));
  const anchors = deduplicateAnchors(matches.flatMap((match) => match.anchors));
  const supportedValues = matches.filter((match) => match.quality === "exact").length;

  if (supportedValues === values.length && anchors.length > 0) {
    const lowOcr = matches.some((match) => match.lowOcr);
    const review = {
      confidence: lowOcr ? CONFIDENCE.lowOcr : CONFIDENCE.verified,
      evidence: anchors,
      status: lowOcr ? ("low_ocr_confidence" as const) : ("verified" as const),
    };
    return lowOcr ? { ...review, message: "The source evidence has low OCR confidence." } : review;
  }

  const unclear = matches.find((match) => match.quality !== "exact")?.quality ?? "none";
  return {
    confidence:
      supportedValues === 0
        ? CONFIDENCE.needsReview
        : roundTwo((CONFIDENCE.verified * supportedValues) / values.length),
    evidence: anchors,
    message: REVIEW_MESSAGES[unclear === "exact" ? "none" : unclear],
    status: "needs_review",
  };
};

const tableCellField = (valueType: DiscoveredField["valueType"]): DiscoveredField => ({
  description: "Discovered table cell.",
  id: "table_cell",
  label: "Table cell",
  repeatable: false,
  required: false,
  valueType: valueType === "long_text" || valueType === "select" ? "text" : valueType,
});

interface TableCell {
  readonly field: DiscoveredField;
  readonly value: GenericScalarValue;
}

const holdsCells = (
  row: EvidenceRow,
  cells: readonly TableCell[],
  index: EvidenceIndex,
): boolean => {
  const unused = [...row.cells];
  return cells.every(({ field, value }) => {
    const position = unused.findIndex(
      (candidate) =>
        matchValue(field.valueType, value, candidate.text, index.dateOrder) === "exact",
    );
    if (position < 0) return false;
    unused.splice(position, 1);
    return true;
  });
};

const reviewTable = (
  schema: DiscoveredDocumentSchema,
  tableId: string,
  rows: readonly Readonly<Record<string, GenericTableCellValue>>[],
  index: EvidenceIndex,
): GenericTableReview => {
  if (rows.length === 0) {
    return { confidence: 0, evidence: [], rowCount: 0, status: "missing" };
  }

  const table = schema.tables.find((item) => item.id === tableId);
  if (table === undefined) {
    return { confidence: 0.25, evidence: [], rowCount: rows.length, status: "needs_review" };
  }

  const evidence: GenericEvidenceAnchor[] = [];
  let populatedCells = 0;
  let supportedCells = 0;
  let lowOcr = false;

  let scatteredRows = 0;

  for (const row of rows) {
    const cells = table.columns.flatMap((column) => {
      const value = row[column.id];
      return value === null || value === undefined
        ? []
        : [{ field: tableCellField(column.valueType), value }];
    });
    if (cells.length === 0) continue;
    populatedCells += cells.length;

    const matches = cells.map(({ field, value }) => ({
      field,
      match: matchScalar(field, value, index),
    }));
    supportedCells += matches.filter(({ match }) => match.quality === "exact").length;
    lowOcr ||= matches.some(({ match }) => match.lowOcr);

    // Long text can wrap onto the next line, so only the other cells must share a row.
    const anchored = cells.filter(({ field }) => !isWrappingType(field.valueType));
    const mustShareRow = anchored.length > 0 ? anchored : cells;
    const home = index.rows.find((candidate) => holdsCells(candidate, cells, index));
    const partialHome =
      home ??
      index.rows.find((candidate) => {
        const text = cells.filter(({ field }) => isWrappingType(field.valueType));
        const textOnAnyRow = text.some(({ field, value }) =>
          index.rows.some((other) => holdsCells(other, [{ field, value }], index)),
        );
        return !textOnAnyRow && holdsCells(candidate, mustShareRow, index);
      });
    if (partialHome !== undefined) {
      evidence.push(anchorFromCandidate(partialHome.summary, index.layout));
    } else {
      if (index.rows.length > 0) scatteredRows += 1;
      evidence.push(...matches.flatMap(({ match }) => match.anchors));
    }
  }

  const anchors = deduplicateAnchors(evidence);
  if (
    scatteredRows === 0 &&
    populatedCells > 0 &&
    supportedCells === populatedCells &&
    anchors.length > 0
  ) {
    const review = {
      confidence: lowOcr ? CONFIDENCE.lowOcr : CONFIDENCE.verified,
      evidence: anchors,
      rowCount: rows.length,
      status: lowOcr ? ("low_ocr_confidence" as const) : ("verified" as const),
    };
    return lowOcr ? { ...review, message: "Some table evidence has low OCR confidence." } : review;
  }

  return {
    confidence:
      populatedCells === 0
        ? CONFIDENCE.needsReview
        : roundTwo((CONFIDENCE.verified * supportedCells) / populatedCells),
    evidence: anchors,
    message:
      supportedCells === populatedCells && scatteredRows > 0
        ? "The values are in the document, but some were not found together on the same row."
        : "One or more table cells could not be grounded in source evidence.",
    rowCount: rows.length,
    status: "needs_review",
  };
};

const warningForField = (fieldId: string, review: GenericValueReview): GenericDocumentWarning => {
  switch (review.status) {
    case "missing":
      return {
        code: "field_missing",
        fieldIds: [fieldId],
        message: "A discovered field is missing from the document.",
      };
    case "low_ocr_confidence":
      return {
        code: "low_ocr_confidence",
        fieldIds: [fieldId],
        message: "A field is supported by low-confidence OCR evidence.",
      };
    case "conflicting":
      return {
        code: "field_conflict",
        fieldIds: [fieldId],
        message: "A field has conflicting source evidence.",
      };
    case "needs_review":
      return {
        code: "field_needs_review",
        fieldIds: [fieldId],
        message: "A field could not be fully grounded in source evidence.",
      };
    case "verified":
      throw new Error("Verified fields do not require warnings.");
  }
};

export const createGenericGroundingService = (): GenericGroundingService => ({
  ground: ({ documentSchema, inputTruncated, layout, values }): GenericDocumentExtractionResult => {
    const index = buildEvidenceIndex(layout);
    const labels = documentSchema.sections.flatMap((section) =>
      section.fields.map((field) => ({ id: field.id, label: field.label })),
    );
    const fieldReviews: Record<string, GenericValueReview> = {};
    const tableReviews: Record<string, GenericTableReview> = {};
    const warnings: GenericDocumentWarning[] = [];
    let included = 0;
    let score = 0;

    for (const section of documentSchema.sections) {
      for (const field of section.fields) {
        const value = values.fields[field.id] ?? null;
        const areas = findLabelledAreas(
          field,
          labels.filter((item) => item.id !== field.id).map((item) => item.label),
          layout.lines ?? [],
          layout.paragraphs,
        );
        const review = reviewValue(field, value, areas, index);
        fieldReviews[field.id] = review;
        if (value !== null || field.required) {
          included += 1;
          score += review.confidence;
        }
        if (review.status !== "verified") warnings.push(warningForField(field.id, review));
      }
    }

    for (const table of documentSchema.tables) {
      const rows = values.tables[table.id] ?? [];
      const review = reviewTable(documentSchema, table.id, rows, index);
      tableReviews[table.id] = review;
      included += 1;
      score += review.confidence;
      if (review.status !== "verified") {
        warnings.push({
          code:
            review.status === "low_ocr_confidence" ? "low_ocr_confidence" : "table_needs_review",
          message: "A discovered table requires review.",
          tableIds: [table.id],
        });
      }
    }

    if (inputTruncated) {
      warnings.push({
        code: "truncated_input",
        message:
          "Only the configured leading document content was provided to the extraction model.",
      });
    }

    const confidence = roundTwo(included === 0 ? 0 : score / included);
    const reviewRequired =
      inputTruncated ||
      confidence < 0.75 ||
      Object.values(fieldReviews).some((review) => review.status !== "verified") ||
      Object.values(tableReviews).some((review) => review.status !== "verified");

    const result: GenericDocumentExtractionResult = {
      confidence,
      document: {
        contentUnit: layout.contentUnit,
        contentUnitCount: layout.contentUnitCount,
        detectedType: documentSchema.documentType,
        language: documentSchema.language,
        sourceFormat: layout.sourceFormat,
        title: documentSchema.title,
      },
      review: { fields: fieldReviews, tables: tableReviews },
      reviewRequired,
      schema: documentSchema,
      values,
      warnings: warnings.slice(0, GENERIC_DOCUMENT_LIMITS.maxWarnings),
    };

    return buildGenericDocumentExtractionResultSchema(documentSchema).parse(result);
  },
});
