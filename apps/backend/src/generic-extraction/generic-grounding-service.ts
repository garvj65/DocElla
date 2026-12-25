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
  createValueMatcher,
  holdsValueOfType,
  isWrappingType,
  matchValue,
  SourceText,
  type MatchQuality,
  type ValueMatcher,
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
  readonly source: SourceText;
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

const toCandidate = (
  item: {
    readonly confidence?: number;
    readonly content: string;
    readonly regions: readonly DocumentLayoutRegion[];
  },
  order: NumericDateOrder | undefined,
): EvidenceCandidate => {
  const source = new SourceText(item.content, order);
  return item.confidence === undefined
    ? { regions: item.regions, source }
    : { confidence: item.confidence, regions: item.regions, source };
};

const buildEvidenceIndex = (layout: DocumentLayoutResult): EvidenceIndex => {
  const lines = layout.lines ?? [];
  const dateOrder = inferNumericDateOrder(layout.content);
  const candidateOf = (item: Parameters<typeof toCandidate>[0]): EvidenceCandidate =>
    toCandidate(item, dateOrder);
  const paragraphs = layout.paragraphs.map(candidateOf);
  const rows: EvidenceRow[] = lines.map((line) => ({
    cells: line.segments.map(candidateOf),
    summary: candidateOf(line),
  }));

  for (const table of layout.tables) {
    const byRow = new Map<number, EvidenceCandidate[]>();
    for (const cell of table.cells) {
      const row = byRow.get(cell.rowIndex);
      if (row === undefined) byRow.set(cell.rowIndex, [candidateOf(cell)]);
      else row.push(candidateOf(cell));
    }
    for (const cells of byRow.values()) {
      const [first] = cells;
      if (first === undefined) continue;
      const text = cells.map((cell) => cell.source.text).join(" ");
      rows.push({ cells, summary: { ...first, source: new SourceText(text, dateOrder) } });
    }
  }

  const cells = [
    ...(lines.length > 0 ? [] : paragraphs),
    ...rows.flatMap((row) => row.cells),
  ].filter((candidate) => candidate.source.text.trim().length > 0);

  return {
    cells: cells.length > 0 ? cells : [candidateOf({ content: layout.content, regions: [] })],
    dateOrder,
    layout,
    rows,
    wrapped:
      lines.length > 0
        ? [...rows.slice(0, lines.length).map((row) => row.summary), ...paragraphs]
        : [],
  };
};

const anchorFromCandidate = (
  candidate: EvidenceCandidate,
  layout: DocumentLayoutResult,
): GenericEvidenceAnchor => {
  const region = candidate.regions[0];
  const base = {
    location: region?.location ?? defaultLocation(layout),
    text: candidate.source.text.trim().slice(0, GENERIC_DOCUMENT_LIMITS.maxEvidenceTextLength),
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
  matches: ValueMatcher,
  candidates: readonly EvidenceCandidate[],
  index: EvidenceIndex,
): MatchedEvidence => {
  const found = candidates
    .map((candidate) => ({ candidate, quality: matches(candidate.source) }))
    .filter((match) => match.quality !== "none");
  const quality = bestQuality(found.map((match) => match.quality));
  const best = found.filter((match) => match.quality === quality);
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
  const matcher = createValueMatcher(field.valueType, value);
  const direct = matchCandidates(matcher, index.cells, index);
  const canWrap = isWrappingType(field.valueType) || field.valueType === "date";
  if (direct.quality === "exact" || !canWrap) return direct;
  const wrapped = matchCandidates(matcher, index.wrapped, index);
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
      items.map(({ area }) =>
        anchorFromCandidate(toCandidate(area.source, index.dateOrder), index.layout),
      ),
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
  readonly matches: ValueMatcher;
  readonly value: GenericScalarValue;
}

// The row's cells that hold these values, each used once, or undefined if one is not there.
const cellsHolding = (
  row: EvidenceRow,
  cells: readonly TableCell[],
): readonly EvidenceCandidate[] | undefined => {
  const used = new Set<EvidenceCandidate>();
  for (const { matches } of cells) {
    const holder = row.cells.find(
      (candidate) => !used.has(candidate) && matches(candidate.source) === "exact",
    );
    if (holder === undefined) return undefined;
    used.add(holder);
  }
  return [...used];
};

const findRow = (
  rows: readonly EvidenceRow[],
  cells: readonly TableCell[],
): { readonly holders: readonly EvidenceCandidate[]; readonly row: EvidenceRow } | undefined => {
  for (const row of rows) {
    const holders = cellsHolding(row, cells);
    if (holders !== undefined) return { holders, row };
  }
  return undefined;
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
        : [
            {
              field: tableCellField(column.valueType),
              matches: createValueMatcher(tableCellField(column.valueType).valueType, value),
              value,
            },
          ];
    });
    if (cells.length === 0) continue;
    populatedCells += cells.length;

    const home = findRow(index.rows, cells);
    if (home !== undefined) {
      supportedCells += cells.length;
      lowOcr ||= home.holders.some(isLowOcr);
      evidence.push(anchorFromCandidate(home.row.summary, index.layout));
      continue;
    }

    const found = cells.map(({ field, value }) => matchScalar(field, value, index));
    supportedCells += found.filter((match) => match.quality === "exact").length;
    lowOcr ||= found.some((match) => match.lowOcr);

    // Long text can wrap onto the next line. If none of it fits on one row, the other cells
    // still have to share a row.
    const texts = cells.filter(({ field }) => isWrappingType(field.valueType));
    const others = cells.filter(({ field }) => !isWrappingType(field.valueType));
    const textWraps = texts.every((cell) => findRow(index.rows, [cell]) === undefined);
    const wrappedHome = textWraps && others.length > 0 ? findRow(index.rows, others) : undefined;
    if (wrappedHome !== undefined) {
      evidence.push(anchorFromCandidate(wrappedHome.row.summary, index.layout));
    } else {
      if (index.rows.length > 0) scatteredRows += 1;
      evidence.push(...found.flatMap((match) => match.anchors));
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
