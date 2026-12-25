// Measures the review states without calling a model:
// right values should come back verified, wrong ones should not.
//
//   npm run eval:grounding -- [--split=dev|holdout] [--failures]
import { readFileSync, readdirSync } from "node:fs";
import { pathToFileURL } from "node:url";

import { evaluateCase, summarise } from "./grounding-evaluation.mjs";

const option = (name) =>
  process.argv.find((argument) => argument.startsWith(`--${name}=`))?.split("=")[1];
const dist = option("dist")
  ? pathToFileURL(`${option("dist")}/`)
  : new URL("../apps/backend/dist/", import.meta.url);
const { createPdfDocumentLayoutProvider } = await import(
  new URL("document-layout/pdf-document-layout-provider.js", dist).href
);
const { createGenericGroundingService } = await import(
  new URL("generic-extraction/generic-grounding-service.js", dist).href
);

const cases = readdirSync(new URL("cases/", import.meta.url))
  .sort()
  .map((name) => JSON.parse(readFileSync(new URL(`cases/${name}`, import.meta.url), "utf8")));
const baseline = JSON.parse(readFileSync(new URL("baseline.json", import.meta.url), "utf8"));
const layoutProvider = createPdfDocumentLayoutProvider();
const groundingService = createGenericGroundingService();
const kinds = [
  "correct",
  "correct table",
  "altered",
  "swapped",
  "invented",
  "altered table cell",
  "swapped table cells",
  "contradiction",
];

for (const split of option("split") ? [option("split")] : ["dev", "holdout"]) {
  const outcomes = [];
  const selected = cases.filter((item) => item.split === split);
  for (const evaluationCase of selected) {
    const bytes = new Uint8Array(readFileSync(new URL(evaluationCase.file, import.meta.url)));
    outcomes.push(
      ...(await evaluateCase({ bytes, evaluationCase, groundingService, layoutProvider })),
    );
  }
  const summary = summarise(outcomes);
  console.log(`\n${split}: ${String(selected.length)} documents`);
  for (const kind of kinds) {
    if (summary[kind] === undefined) continue;
    const verb = kind.startsWith("correct") ? "accepted" : "flagged";
    console.log(
      `  ${kind.padEnd(20)} ${String(summary[kind].good).padStart(3)} of ${String(summary[kind].total).padStart(3)} ${verb}`,
    );
  }
  const wrongKinds = kinds.filter((kind) => !kind.startsWith("correct"));
  const add = (names, key) => names.reduce((total, kind) => total + (summary[kind]?.[key] ?? 0), 0);
  console.log(
    `  all right values accepted: ${add(kinds.slice(0, 2), "good")} of ${add(kinds.slice(0, 2), "total")}; all wrong values flagged: ${add(wrongKinds, "good")} of ${add(wrongKinds, "total")}`,
  );
  if (process.argv.includes("--check")) {
    const minimum = baseline[split];
    const right = add(kinds.slice(0, 2), "good");
    const flagged = add(wrongKinds, "good");
    if (right < minimum.rightAccepted || flagged < minimum.wrongFlagged) {
      console.error(
        `  below the baseline of ${minimum.rightAccepted} accepted and ${minimum.wrongFlagged} flagged`,
      );
      process.exitCode = 1;
    }
  }
  if (process.argv.includes("--failures")) {
    for (const item of outcomes) {
      const accepted = item.status === "verified";
      if (accepted !== item.kind.startsWith("correct")) {
        console.log(
          `    ${item.caseId} ${item.kind} ${item.target}=${String(item.value)} -> ${item.status}`,
        );
      }
    }
  }
}
