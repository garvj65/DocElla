// Measures the live model against the answer keys. Sends the invented evaluation documents
// to Groq and writes evals/results/extraction-<date>.md.
//
//   GROQ_API_KEY=... FRONTEND_ORIGIN=http://localhost:5173 npm run eval:extraction
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";

import pino from "pino";

import { parseEnvironment } from "../apps/backend/dist/config/environment.js";
import { createPdfDocumentLayoutProvider } from "../apps/backend/dist/document-layout/pdf-document-layout-provider.js";
import { createGroqClient } from "../apps/backend/dist/extraction/groq-client.js";
import { createGenericGroqExtractors } from "../apps/backend/dist/generic-extraction/generic-groq-extractor.js";
import { createGenericGroundingService } from "../apps/backend/dist/generic-extraction/generic-grounding-service.js";
import { formatReport, judgeExtraction } from "./extraction-evaluation.mjs";

const environment = parseEnvironment({
  FRONTEND_ORIGIN: "http://localhost:5173",
  ...process.env,
  DEMO_MODE: "false",
});
const { valueExtractor } = createGenericGroqExtractors({
  client: createGroqClient(environment),
  environment,
  logger: pino({ level: "silent" }),
});
const layoutProvider = createPdfDocumentLayoutProvider();
const groundingService = createGenericGroundingService();
const results = [];

for (const name of readdirSync(new URL("cases/", import.meta.url)).sort()) {
  const evaluationCase = JSON.parse(
    readFileSync(new URL(`cases/${name}`, import.meta.url), "utf8"),
  );
  const { documentSchema, id, split } = evaluationCase;
  try {
    const layout = await layoutProvider.analyze({
      bytes: new Uint8Array(readFileSync(new URL(evaluationCase.file, import.meta.url))),
      filename: `${id}.pdf`,
      mediaType: "application/pdf",
      sourceFormat: "pdf",
    });
    const values = await valueExtractor.extract({ documentSchema, layout });
    const { review } = groundingService.ground({
      documentSchema,
      inputTruncated: false,
      layout,
      values,
    });
    results.push({ id, split, ...judgeExtraction({ evaluationCase, review, values }) });
  } catch (error) {
    results.push({ error: error.code ?? error.message, id, split });
  }
  const latest = results.at(-1);
  console.log(`${id}: ${latest.verdict ?? `error ${latest.error}`}`);
}

const date = new Date().toISOString().slice(0, 10);
const report = formatReport({ date, model: environment.groqModel, results });
mkdirSync(new URL("results/", import.meta.url), { recursive: true });
writeFileSync(new URL(`results/extraction-${date}.md`, import.meta.url), report);
console.log(`\n${report}`);
if (results.some((result) => result.error !== undefined)) process.exitCode = 1;
