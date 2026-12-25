import type { GenericEvidenceAnchor } from "@docella/schemas/public";

const percent = (value: number): string => `${String(Math.round(value * 10_000) / 100)}%`;

// Boxes arrive as fractions of the page, so they stay in place at any size.
export function EvidenceMarks({
  evidence,
  pageNumber,
}: {
  readonly evidence: readonly GenericEvidenceAnchor[];
  readonly pageNumber: number;
}) {
  return evidence
    .filter(({ location }) => location.kind === "page" && location.pageNumber === pageNumber)
    .map(({ boundingPolygon, text }, index) => {
      if (boundingPolygon === undefined) return null;
      const xs = boundingPolygon.map((point) => point.x);
      const ys = boundingPolygon.map((point) => point.y);
      const [left, top] = [Math.min(...xs), Math.min(...ys)];
      return (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute rounded-sm bg-amber-300/40 outline outline-2 outline-offset-2 outline-amber-600"
          data-testid="evidence-mark"
          key={`${String(index)}-${text}`}
          style={{
            height: percent(Math.max(...ys) - top),
            left: percent(left),
            top: percent(top),
            width: percent(Math.max(...xs) - left),
          }}
        />
      );
    });
}
