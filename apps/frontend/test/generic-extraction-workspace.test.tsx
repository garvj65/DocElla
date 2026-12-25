import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { FrontendApiError } from "../src/api/api-error";
import type { GenericDocumentApi } from "../src/api/generic-document-api";
import { GenericExtractionWorkspace } from "../src/features/generic-extraction/generic-extraction-workspace";
import { genericDocumentResult } from "./support/generic-document";

// jsdom cannot draw a PDF. The page preview has its own test, and the real renderer is
// checked in a browser by scripts/browser-check.mjs.
vi.mock("../src/features/generic-extraction/pdf-renderer", () => ({
  isCancelledRender: () => false,
  loadPdf: () => new Promise(() => undefined),
}));

const validPdf = () =>
  new File(["%PDF-1.7\nInvoice INV-1001"], "invoice.pdf", {
    type: "application/pdf",
  });

const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((fulfill) => {
    resolve = fulfill;
  });
  return { promise, resolve };
};

describe("generic extraction workspace", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("validates a file, submits it explicitly, and renders the structured review", async () => {
    const api: GenericDocumentApi = {
      extract: vi.fn(() => Promise.resolve(genericDocumentResult)),
    };

    render(<GenericExtractionWorkspace api={api} />);
    const input = screen.getByLabelText(/Drop a document here/i);
    const file = validPdf();
    await userEvent.upload(input, file);

    const analyze = await screen.findByRole("button", { name: "Analyze document" });
    expect(analyze).toBeEnabled();
    expect(api.extract).not.toHaveBeenCalled();

    await userEvent.click(analyze);
    expect(await screen.findByRole("heading", { name: "Invoice INV-1001" })).toBeInTheDocument();
    expect(api.extract).toHaveBeenCalledWith(
      expect.objectContaining({ file, signal: expect.any(AbortSignal) }),
    );
  });

  it("invalidates a cancelled request even when the API ignores abort and resolves late", async () => {
    const pending = deferred<typeof genericDocumentResult>();
    const api: GenericDocumentApi = {
      extract: vi.fn(() => pending.promise),
    };

    render(<GenericExtractionWorkspace api={api} />);
    await userEvent.upload(screen.getByLabelText(/Drop a document here/i), validPdf());
    await userEvent.click(await screen.findByRole("button", { name: "Analyze document" }));
    await userEvent.click(await screen.findByRole("button", { name: "Cancel" }));

    await act(async () => {
      pending.resolve(genericDocumentResult);
      await pending.promise;
    });

    expect(screen.queryByRole("heading", { name: "Invoice INV-1001" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Analyze document" })).toBeEnabled();
  });

  it("maps backend failures to safe messages and request IDs", async () => {
    const api: GenericDocumentApi = {
      extract: vi.fn(() =>
        Promise.reject(
          new FrontendApiError({
            code: "DOCUMENT_LAYOUT_PROVIDER_NOT_CONFIGURED",
            message: "raw provider detail",
            requestId: "req_layout_1",
            status: 503,
          }),
        ),
      ),
    };

    render(<GenericExtractionWorkspace api={api} />);
    await userEvent.upload(screen.getByLabelText(/Drop a document here/i), validPdf());
    await userEvent.click(await screen.findByRole("button", { name: "Analyze document" }));

    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(/not configured/i));
    expect(screen.getByRole("alert")).toHaveTextContent("req_layout_1");
    expect(screen.getByRole("alert")).not.toHaveTextContent("raw provider detail");
  });

  it("offers sample documents and analyses the chosen one", async () => {
    const api: GenericDocumentApi = {
      extract: vi.fn(() => Promise.resolve(genericDocumentResult)),
    };
    const sampleFile = validPdf();
    const samplesApi = {
      list: vi.fn(() =>
        Promise.resolve({
          mode: "demo" as const,
          samples: [
            {
              description: "One answer is wrong on purpose.",
              filename: "gst-invoice.pdf",
              id: "gst-invoice",
              label: "GST invoice",
            },
          ],
        }),
      ),
      load: vi.fn(() => Promise.resolve(sampleFile)),
    };

    render(<GenericExtractionWorkspace api={api} samplesApi={samplesApi} />);
    expect(await screen.findByText(/no model is called/iu)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /GST invoice/u }));

    expect(await screen.findByRole("heading", { name: "Invoice INV-1001" })).toBeInTheDocument();
    expect(api.extract).toHaveBeenCalledWith(expect.objectContaining({ file: sampleFile }));
  });

  it("stays usable when the sample list cannot be loaded", async () => {
    const samplesApi = {
      list: vi.fn(() => Promise.reject(new Error("offline"))),
      load: vi.fn(),
    };
    render(<GenericExtractionWorkspace api={{ extract: vi.fn() }} samplesApi={samplesApi} />);

    await waitFor(() => expect(samplesApi.list).toHaveBeenCalled());
    expect(screen.getByLabelText(/Drop a document here/iu)).toBeInTheDocument();
    expect(screen.queryByText(/Try a sample/iu)).not.toBeInTheDocument();
  });

  it("explains that demo mode reads only the samples", async () => {
    const api: GenericDocumentApi = {
      extract: vi.fn(() =>
        Promise.reject(
          new FrontendApiError({ code: "DEMO_MODE_SAMPLES_ONLY", message: "raw", status: 422 }),
        ),
      ),
    };
    render(<GenericExtractionWorkspace api={api} />);
    await userEvent.upload(screen.getByLabelText(/Drop a document here/iu), validPdf());
    await userEvent.click(await screen.findByRole("button", { name: "Analyze document" }));

    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(/demo mode reads only the samples/iu),
    );
  });
});
