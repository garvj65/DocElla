// Copies three evaluation documents into the app as built-in samples.
// The recorded answers are written by hand, not produced by a model, and the first one
// contains a deliberate mistake so the review states have something to catch.
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

const target = new URL("../apps/backend/assets/samples/", import.meta.url);
mkdirSync(target, { recursive: true });

const samples = [
  {
    caseId: "dev-01-gst-invoice",
    description: "One answer is wrong on purpose. See whether the review catches it.",
    id: "gst-invoice",
    label: "GST invoice",
    mistakes: { total: 17000 },
  },
  {
    caseId: "dev-10-conflicting-total",
    description: "Page 1 and page 2 disagree about the total.",
    id: "conflicting-total",
    label: "Two different totals",
    mistakes: {},
  },
  {
    caseId: "dev-02-bilingual-invoice",
    description: "Hindi and English on one bill.",
    id: "hindi-bill",
    label: "Hindi and English bill",
    mistakes: {},
  },
];

for (const { caseId, description, id, label, mistakes } of samples) {
  const source = JSON.parse(readFileSync(new URL(`cases/${caseId}.json`, import.meta.url), "utf8"));
  copyFileSync(new URL(source.file, import.meta.url), new URL(`${id}.pdf`, target));
  writeFileSync(
    new URL(`${id}.json`, target),
    `${JSON.stringify(
      {
        description,
        documentSchema: { ...source.documentSchema, title: label },
        id,
        label,
        values: {
          fields: { ...source.expected.fields, ...mistakes },
          tables: source.expected.tables,
        },
      },
      null,
      2,
    )}\n`,
  );
}
