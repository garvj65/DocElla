import type { GenericEvidenceAnchor } from "@docella/schemas/public";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { EvidenceMarks } from "./evidence-marks";
import { isCancelledRender, loadPdf as defaultLoadPdf, type LoadedPdf } from "./pdf-renderer";

const NO_EVIDENCE: readonly GenericEvidenceAnchor[] = [];

const firstPageOf = (evidence: readonly GenericEvidenceAnchor[]): number | undefined => {
  const location = evidence.find((anchor) => anchor.location.kind === "page")?.location;
  return location?.kind === "page" ? location.pageNumber : undefined;
};

const pageButtonClass =
  "rounded border border-slate-300 bg-white p-1.5 text-slate-700 transition hover:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-200 disabled:opacity-40";

export function PdfPagePreview({
  evidence = NO_EVIDENCE,
  file,
  loadPdf = defaultLoadPdf,
}: {
  readonly evidence?: readonly GenericEvidenceAnchor[];
  readonly file: File;
  readonly loadPdf?: (file: File) => Promise<LoadedPdf>;
}) {
  const [pdf, setPdf] = useState<LoadedPdf | undefined>();
  const [failed, setFailed] = useState(false);
  const [pageNumber, setPageNumber] = useState(() => firstPageOf(evidence) ?? 1);
  const [shownEvidence, setShownEvidence] = useState(evidence);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const loadRef = useRef(loadPdf);

  if (shownEvidence !== evidence) {
    setShownEvidence(evidence);
    setPageNumber(firstPageOf(evidence) ?? pageNumber);
  }

  useEffect(() => {
    let active = true;
    let opened: LoadedPdf | undefined;
    setFailed(false);
    loadRef.current(file).then(
      (loaded) => {
        if (!active) {
          loaded.close();
          return;
        }
        opened = loaded;
        setPdf(loaded);
      },
      () => {
        if (active) setFailed(true);
      },
    );
    return () => {
      active = false;
      opened?.close();
      setPdf(undefined);
    };
  }, [file]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (pdf === undefined || canvas === null) return;
    let active = true;
    pdf.renderPage(pageNumber, canvas).catch((error: unknown) => {
      if (active && !isCancelledRender(error)) setFailed(true);
    });
    return () => {
      active = false;
    };
  }, [pageNumber, pdf]);

  if (failed) {
    return (
      <p className="rounded border border-slate-200 bg-white px-4 py-10 text-center text-sm text-slate-600">
        The page preview could not be drawn. The source evidence is still listed below.
      </p>
    );
  }

  return (
    <div>
      {pdf === undefined ? null : (
        <div className="mb-2 flex items-center justify-center gap-3 text-xs text-slate-700">
          <button
            aria-label="Previous page"
            className={pageButtonClass}
            disabled={pageNumber <= 1}
            type="button"
            onClick={() => {
              setPageNumber(pageNumber - 1);
            }}
          >
            <ChevronLeft aria-hidden="true" className="h-4 w-4" />
          </button>
          <span>{`Page ${String(pageNumber)} of ${String(pdf.pageCount)}`}</span>
          <button
            aria-label="Next page"
            className={pageButtonClass}
            disabled={pageNumber >= pdf.pageCount}
            type="button"
            onClick={() => {
              setPageNumber(pageNumber + 1);
            }}
          >
            <ChevronRight aria-hidden="true" className="h-4 w-4" />
          </button>
        </div>
      )}
      <div className="relative overflow-hidden rounded border border-slate-200 bg-white">
        <canvas
          aria-label={`Page ${String(pageNumber)} of ${file.name}`}
          className="block h-auto min-h-[320px] w-full"
          ref={canvasRef}
          role="img"
        />
        {pdf === undefined ? null : <EvidenceMarks evidence={evidence} pageNumber={pageNumber} />}
      </div>
    </div>
  );
}
