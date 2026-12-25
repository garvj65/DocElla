import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { PdfPagePreview } from "../src/features/generic-extraction/pdf-page-preview";
import type { LoadedPdf } from "../src/features/generic-extraction/pdf-renderer";

const file = new File(["%PDF-1.7"], "invoice.pdf", { type: "application/pdf" });
const box = (left: number, top: number) => [
  { x: left, y: top },
  { x: left + 0.2, y: top },
  { x: left + 0.2, y: top + 0.05 },
  { x: left, y: top + 0.05 },
];

const createPdf = () => {
  const pdf: LoadedPdf = {
    close: vi.fn(),
    pageCount: 3,
    renderPage: vi.fn(() => Promise.resolve()),
  };
  return pdf;
};

describe("PDF page preview", () => {
  it("opens the page that holds the evidence and marks the exact spot", async () => {
    const pdf = createPdf();
    render(
      <PdfPagePreview
        evidence={[
          {
            boundingPolygon: box(0.5, 0.25),
            location: { kind: "page", pageNumber: 2 },
            text: "11,800.00",
          },
        ]}
        file={file}
        loadPdf={() => Promise.resolve(pdf)}
      />,
    );

    expect(await screen.findByText("Page 2 of 3")).toBeInTheDocument();
    const mark = await screen.findByTestId("evidence-mark");
    expect(mark).toHaveStyle({ height: "5%", left: "50%", top: "25%", width: "20%" });
    await waitFor(() =>
      expect(pdf.renderPage).toHaveBeenLastCalledWith(2, expect.any(HTMLCanvasElement)),
    );
  });

  it("shows marks only on the page they belong to", async () => {
    render(
      <PdfPagePreview
        evidence={[1, 3].map((pageNumber) => ({
          boundingPolygon: box(0.1, 0.1),
          location: { kind: "page" as const, pageNumber },
          text: `Total on page ${String(pageNumber)}`,
        }))}
        file={file}
        loadPdf={() => Promise.resolve(createPdf())}
      />,
    );

    expect(await screen.findByText("Page 1 of 3")).toBeInTheDocument();
    expect(screen.getAllByTestId("evidence-mark")).toHaveLength(1);
    await userEvent.click(screen.getByRole("button", { name: "Next page" }));
    expect(screen.getByText("Page 2 of 3")).toBeInTheDocument();
    expect(screen.queryByTestId("evidence-mark")).not.toBeInTheDocument();
  });

  it("closes the document when it is no longer needed", async () => {
    const pdf = createPdf();
    const view = render(<PdfPagePreview file={file} loadPdf={() => Promise.resolve(pdf)} />);
    await screen.findByText("Page 1 of 3");
    view.unmount();

    expect(pdf.close).toHaveBeenCalledTimes(1);
  });

  it("says so when the page cannot be drawn", async () => {
    render(<PdfPagePreview file={file} loadPdf={() => Promise.reject(new Error("broken"))} />);

    expect(await screen.findByText(/page preview could not be drawn/iu)).toBeInTheDocument();
  });
});
