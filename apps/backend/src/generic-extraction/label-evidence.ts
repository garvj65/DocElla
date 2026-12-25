import type { DiscoveredField, GenericBoundingPoint } from "@docella/schemas";

import type {
  DocumentLayoutLine,
  DocumentLayoutTextBlock,
} from "../document-layout/document-layout-types.js";
import { UNREADABLE_GLYPH } from "../extraction/pdf-text-lines.js";
import { normalizeSearch } from "../grounding/normalization.js";
import { holdsValueOfType, isQuantity, isWrappingType } from "./value-matching.js";

export interface LabelledArea {
  // A column header has many values under it, so it can confirm a value but not contradict one.
  readonly canContradict: boolean;
  readonly source: DocumentLayoutTextBlock;
  readonly text: string;
}

const TOKEN = /[\p{L}\p{M}\p{N}\uFFFD]+/gu;
const BELOW_LIMIT = 2.6;

const tokenKey = (token: string): string =>
  normalizeSearch(token.replaceAll(UNREADABLE_GLYPH, "")).replace(/\p{Mark}/gu, "");

const tokensOf = (value: string): readonly string[] =>
  (value.match(TOKEN) ?? []).map(tokenKey).filter((token) => token.length > 0);

// Text after the label when the cell starts with that label, undefined otherwise.
export const textAfterLabel = (label: string, cell: string): string | undefined => {
  const expected = tokensOf(label);
  if (expected.length === 0) return undefined;
  let matched = 0;
  for (const token of cell.matchAll(TOKEN)) {
    const key = tokenKey(token[0]);
    if (key.length === 0) continue;
    if (key !== expected[matched]) return undefined;
    matched += 1;
    if (matched === expected.length) return cell.slice(token.index + token[0].length);
  }
  return undefined;
};

const boxOf = (
  block: DocumentLayoutTextBlock,
): { bottom: number; left: number; page: number; right: number; top: number } | undefined => {
  const region = block.regions[0];
  const polygon: readonly GenericBoundingPoint[] = region?.boundingPolygon ?? [];
  if (polygon.length === 0 || region?.location.kind !== "page") return undefined;
  return {
    bottom: Math.max(...polygon.map((point) => point.y)),
    left: Math.min(...polygon.map((point) => point.x)),
    page: region.location.pageNumber,
    right: Math.max(...polygon.map((point) => point.x)),
    top: Math.min(...polygon.map((point) => point.y)),
  };
};

// "Total: 500" and "Total (INR) 500" carry on into a value. "Total Packages: 57" is a longer
// label that only starts the same way.
const startsWithValue = (field: DiscoveredField, rest: string): boolean => {
  const trimmed = rest.replace(/^\s*\([^)]{0,24}\)/u, "").replace(/^[\s\p{P}\p{S}]+/u, "");
  if (trimmed.length === 0) return false;
  if (isWrappingType(field.valueType)) return /^\s*(?:\([^)]{0,24}\))?\s*[:\-\u2013=]/u.test(rest);
  if (field.valueType === "date") {
    return holdsValueOfType("date", trimmed.split(/\s+/u).slice(0, 4).join(" "));
  }
  if (field.valueType === "identifier") {
    return /\p{Nd}/u.test(trimmed) && /^\s*(?:[#:.\-\u2013=]|\p{Nd})/u.test(rest);
  }
  return holdsValueOfType(field.valueType, trimmed.split(/\s+/u).slice(0, 3).join(" "));
};

// A cell that is nothing but a value of this type, such as "1,800.00" or "INR 1,800".
const isBareValue = (field: DiscoveredField, text: string): boolean => {
  if (!holdsValueOfType(field.valueType, text)) return false;
  return !isQuantity(field.valueType) || !/\p{L}{4}/u.test(text);
};

const nextValueOnLine = (
  field: DiscoveredField,
  segments: readonly DocumentLayoutTextBlock[],
  otherLabels: readonly string[],
): DocumentLayoutTextBlock | undefined => {
  for (const segment of segments) {
    if (otherLabels.some((label) => textAfterLabel(label, segment.content) !== undefined)) {
      return undefined;
    }
    if (isBareValue(field, segment.content)) return segment;
  }
  return undefined;
};

const cellsBelow = (
  field: DiscoveredField,
  label: DocumentLayoutTextBlock,
  lines: readonly DocumentLayoutLine[],
): readonly DocumentLayoutTextBlock[] => {
  const labelBox = boxOf(label);
  if (labelBox === undefined) return [];
  const height = labelBox.bottom - labelBox.top;
  let previousBottom = labelBox.bottom;
  const found: DocumentLayoutTextBlock[] = [];

  for (const line of lines) {
    const cell = line.segments.find((segment) => {
      const box = boxOf(segment);
      return (
        box?.page === labelBox.page &&
        box.top >= previousBottom - height * 0.5 &&
        box.top - previousBottom <= height * BELOW_LIMIT &&
        (Math.abs(box.left - labelBox.left) <= height ||
          Math.abs(box.right - labelBox.right) <= height)
      );
    });
    const box = cell === undefined ? undefined : boxOf(cell);
    if (cell === undefined || box === undefined) continue;
    if (!isBareValue(field, cell.content)) break;
    found.push(cell);
    previousBottom = box.bottom;
    if (found.length === 6) break;
  }
  return found;
};

// The rest of a wrapped block after its label, such as the lines under "Vendor".
const blockAfterLabel = (
  field: DiscoveredField,
  cell: DocumentLayoutTextBlock,
  paragraphs: readonly DocumentLayoutTextBlock[],
): LabelledArea | undefined => {
  const offset = cell.spans[0]?.offset;
  const owner = paragraphs.find((paragraph) =>
    offset === undefined
      ? paragraph.content.startsWith(cell.content)
      : paragraph.spans.some((span) => span.offset === offset),
  );
  if (owner === undefined) return undefined;
  const start = owner.content.indexOf(cell.content);
  const following = owner.content.slice(start);
  const rest = textAfterLabel(field.label, following);
  return rest === undefined || rest.trim().length === 0
    ? undefined
    : { canContradict: true, source: owner, text: rest };
};

export const findLabelledAreas = (
  field: DiscoveredField,
  otherLabels: readonly string[],
  lines: readonly DocumentLayoutLine[],
  paragraphs: readonly DocumentLayoutTextBlock[],
): readonly LabelledArea[] => {
  const areas: LabelledArea[] = [];
  const longerLabels = otherLabels.filter(
    (label) => textAfterLabel(field.label, label) !== undefined,
  );

  for (const line of lines) {
    for (const [index, cell] of line.segments.entries()) {
      const rest = textAfterLabel(field.label, cell.content);
      if (rest === undefined) continue;
      if (longerLabels.some((label) => textAfterLabel(label, cell.content) !== undefined)) continue;

      if (isWrappingType(field.valueType)) {
        const inline = startsWithValue(field, rest);
        if (!inline && tokensOf(rest).length > 0) continue;
        const block = blockAfterLabel(field, cell, paragraphs);
        const neighbour = inline ? undefined : line.segments[index + 1];
        const neighbourIsLabel =
          neighbour !== undefined &&
          otherLabels.some((label) => textAfterLabel(label, neighbour.content) !== undefined);
        const right = neighbourIsLabel ? undefined : neighbour;
        // The value can sit beside the label or under it. When both places hold text the page
        // does not say which one counts, so neither may contradict the extracted value.
        if (right !== undefined) {
          areas.push({ canContradict: block === undefined, source: right, text: right.content });
        }
        if (block !== undefined) areas.push({ ...block, canContradict: right === undefined });
        continue;
      }

      if (startsWithValue(field, rest)) {
        areas.push({ canContradict: true, source: cell, text: rest });
        continue;
      }
      if (tokensOf(rest).length > 0) continue;

      const right = nextValueOnLine(field, line.segments.slice(index + 1), otherLabels);
      if (right !== undefined) {
        areas.push({ canContradict: true, source: right, text: right.content });
        continue;
      }
      const below = cellsBelow(field, cell, lines);
      for (const source of below) {
        areas.push({ canContradict: below.length === 1, source, text: source.content });
      }
    }
  }
  return areas;
};
