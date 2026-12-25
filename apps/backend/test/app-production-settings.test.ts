import request from "supertest";
import { describe, expect, it } from "vitest";

import { createApp } from "../src/app.js";
import {
  createFakeExtractionService,
  createFakePdfGenerationService,
  createSilentLogger,
  testEnvironment,
} from "./support/create-test-app.js";

const createConfiguredApp = (trustProxyHops: number) =>
  createApp({
    environment: { ...testEnvironment, trustProxyHops },
    extractionService: createFakeExtractionService(),
    logger: createSilentLogger(),
    pdfGenerationService: createFakePdfGenerationService(),
  });

describe("production application settings", () => {
  it("does not trust proxy headers by default", () => {
    expect(createConfiguredApp(0).get("trust proxy")).toBe(false);
  });

  it("trusts only the configured proxy hop count", () => {
    expect(createConfiguredApp(1).get("trust proxy")).toBe(1);
    expect(createConfiguredApp(2).get("trust proxy")).toBe(2);
  });

  it("lets the browser show the uploaded document, which lives at a blob address", async () => {
    const response = await request(createConfiguredApp(0)).get("/api/health").expect(200);
    const policy = String(response.headers["content-security-policy"]);

    expect(policy).toContain("img-src 'self' data: blob:");
    expect(policy).toContain("worker-src 'self'");
    expect(policy).toContain("script-src 'self'");
    expect(policy).not.toContain("unsafe-eval");
  });
});
