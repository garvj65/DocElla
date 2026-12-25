import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

export interface LoadedPdf {
  readonly close: () => void;
  readonly pageCount: number;
  readonly renderPage: (pageNumber: number, canvas: HTMLCanvasElement) => Promise<void>;
}

const RENDER_WIDTH = 1400;

export const loadPdf = async (file: File): Promise<LoadedPdf> => {
  const { getDocument, GlobalWorkerOptions } = await import("pdfjs-dist");
  GlobalWorkerOptions.workerSrc = workerUrl;
  const task = getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  const pdf = await task.promise;
  let current: { readonly cancel: () => void } | undefined;

  return {
    close: () => {
      current?.cancel();
      void task.destroy();
    },
    pageCount: pdf.numPages,
    renderPage: async (pageNumber, canvas) => {
      current?.cancel();
      const page = await pdf.getPage(pageNumber);
      const natural = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: RENDER_WIDTH / natural.width });
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      const rendering = page.render({ canvas, viewport });
      current = rendering;
      await rendering.promise;
    },
  };
};

export const isCancelledRender = (error: unknown): boolean =>
  error instanceof Error && error.name === "RenderingCancelledException";
