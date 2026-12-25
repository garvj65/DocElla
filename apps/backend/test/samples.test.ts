import request from "supertest";
import { describe, expect, it } from "vitest";

import { createApp } from "../src/app.js";
import { EnvironmentValidationError, parseEnvironment } from "../src/config/environment.js";
import { createPdfDocumentLayoutProvider } from "../src/document-layout/pdf-document-layout-provider.js";
import { createGenericGroundingService } from "../src/generic-extraction/generic-grounding-service.js";
import {
  createDemoExtractionService,
  createDemoFixedExtractionService,
} from "../src/samples/demo-extraction-service.js";
import { createSampleLibrary } from "../src/samples/sample-library.js";
import {
  createFakePdfGenerationService,
  createSilentLogger,
  testEnvironment,
} from "./support/create-test-app.js";
import { createTestPdf } from "./support/create-test-pdf.js";

const library = createSampleLibrary(new URL("../assets/samples/", import.meta.url));

const createDemoApp = () =>
  createApp({
    environment: { ...testEnvironment, demoMode: true },
    extractionService: createDemoFixedExtractionService(),
    genericExtractionService: createDemoExtractionService({
      groundingService: createGenericGroundingService(),
      layoutService: createPdfDocumentLayoutProvider(),
      library,
    }),
    logger: createSilentLogger(),
    pdfGenerationService: createFakePdfGenerationService(),
    sampleLibrary: library,
  });

const analyseSample = async (id: string) => {
  const app = createDemoApp();
  const document = await request(app).get(`/api/samples/${id}/document`).buffer().expect(200);
  const response = await request(app)
    .post("/api/documents/extract")
    .attach("file", document.body as Buffer, {
      contentType: "application/pdf",
      filename: `${id}.pdf`,
    })
    .expect(200);
  return (response.body as { data: { review: { fields: Record<string, { status: string }> } } })
    .data.review.fields;
};

describe("sample documents and demo mode", () => {
  it("lists the samples and says which mode the server is in", async () => {
    const response = await request(createDemoApp()).get("/api/samples").expect(200);
    const { data } = response.body as {
      data: { mode: string; samples: { id: string; label: string }[] };
    };

    expect(data.mode).toBe("demo");
    expect(data.samples.map((sample) => sample.id).sort()).toEqual([
      "conflicting-total",
      "gst-invoice",
      "hindi-bill",
    ]);
    expect(JSON.stringify(data)).not.toContain("documentSchema");
  });

  it("really grounds a sample and catches the planted mistake", async () => {
    const fields = await analyseSample("gst-invoice");

    expect(fields.total?.status).toBe("conflicting");
    expect(fields.taxable?.status).toBe("verified");
  });

  it("catches a document that contradicts itself", async () => {
    expect((await analyseSample("conflicting-total")).total?.status).toBe("conflicting");
  });

  it("refuses other documents in demo mode with a clear code", async () => {
    const response = await request(createDemoApp())
      .post("/api/documents/extract")
      .attach("file", await createTestPdf(), {
        contentType: "application/pdf",
        filename: "mine.pdf",
      })
      .expect(422);

    expect((response.body as { error: { code: string } }).error.code).toBe(
      "DEMO_MODE_SAMPLES_ONLY",
    );
  });

  it("serves only known sample ids", async () => {
    await request(createDemoApp()).get("/api/samples/unknown/document").expect(404);
    await request(createDemoApp()).get("/api/samples/..%2F..%2Fpackage/document").expect(404);
  });

  it("needs a provider key only when demo mode is off", () => {
    const base = { FRONTEND_ORIGIN: "http://localhost:5173" };

    expect(parseEnvironment({ ...base, DEMO_MODE: "true" }).demoMode).toBe(true);
    expect(() => parseEnvironment(base)).toThrow(EnvironmentValidationError);
    expect(() => parseEnvironment({ ...base, DEMO_MODE: "false" })).toThrow(/GROQ_API_KEY/u);
    expect(() => parseEnvironment({ ...base, DEMO_MODE: "maybe" })).toThrow(/DEMO_MODE/u);
  });
});
