// Builds the evaluation documents and their expected values from one source,
// so a document and its answer key cannot drift apart.
// Every company, person, number and address here is invented.
//
//   CHROME_PATH=/path/to/chrome node evals/generate-documents.mjs
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { devCases } from "./cases-dev.mjs";
import { holdoutCases } from "./cases-holdout.mjs";

const root = fileURLToPath(new URL(".", import.meta.url));
const chrome = process.env.CHROME_PATH;
if (!chrome) throw new Error("Set CHROME_PATH to a Chrome or Chromium binary.");

const font = (weight) =>
  readFileSync(
    join(
      root,
      `../node_modules/@fontsource/noto-sans-devanagari/files/noto-sans-devanagari-devanagari-${weight}-normal.woff2`,
    ),
  ).toString("base64");

const css = `
@font-face{font-family:Deva;font-weight:400;src:url(data:font/woff2;base64,${font(400)})}
@font-face{font-family:Deva;font-weight:700;src:url(data:font/woff2;base64,${font(700)})}
@page{size:A4;margin:16mm}
body{font:10.5pt/1.45 Arial,"Liberation Sans",Deva,sans-serif;color:#111;margin:0}
h1{font-size:18pt;margin:0 0 6mm}.row{display:flex;justify-content:space-between;gap:10mm}
.muted{color:#555}table{width:100%;border-collapse:collapse;margin:5mm 0}
th,td{border-bottom:.3mm solid #bbb;padding:1.6mm 2mm;text-align:left}td.n,th.n{text-align:right}
.sum{margin-left:auto;width:75mm}.sum div{display:flex;justify-content:space-between;padding:.8mm 0}
.cards{display:grid;grid-template-columns:repeat(3,1fr);gap:5mm;margin:5mm 0}
.cards b{display:block;font-size:8.5pt;color:#555;font-weight:400}.break{break-before:page}
.receipt{width:78mm;font-family:"Courier New","Liberation Mono",monospace;font-size:9.5pt}
.receipt div{display:flex;justify-content:space-between}p{margin:0 0 3mm}`;

mkdirSync(join(root, "documents"), { recursive: true });
mkdirSync(join(root, "cases"), { recursive: true });
const work = mkdtempSync(join(tmpdir(), "docella-evals-"));

const toCase = (split, spec) => ({
  documentSchema: {
    documentType: spec.type,
    documentTypeLabel: spec.typeLabel,
    language: spec.language,
    schemaVersion: 1,
    sections: [
      {
        description: "",
        fields: spec.fields.map(([id, label, valueType]) => ({
          description: "",
          id,
          label,
          repeatable: false,
          required: false,
          valueType,
        })),
        id: "main",
        label: "Main",
      },
    ],
    tables: (spec.tables ?? []).map((table) => ({
      columns: table.columns.map(([id, label, valueType]) => ({
        description: "",
        id,
        label,
        required: false,
        valueType,
      })),
      description: "",
      id: table.id,
      label: table.label,
    })),
    title: null,
  },
  expected: {
    fields: Object.fromEntries(spec.fields.map(([id, , , value]) => [id, value])),
    tables: Object.fromEntries(
      (spec.tables ?? []).map((table) => [
        table.id,
        table.rows.map((row) =>
          Object.fromEntries(table.columns.map(([id], index) => [id, row[index]])),
        ),
      ]),
    ),
  },
  file: `documents/${spec.id}.pdf`,
  id: spec.id,
  ...(spec.conflict === undefined ? {} : { conflict: spec.conflict }),
  note: spec.note,
  split,
});

for (const [split, specs] of [
  ["dev", devCases],
  ["holdout", holdoutCases],
]) {
  for (const spec of specs) {
    const html = join(work, `${spec.id}.html`);
    writeFileSync(
      html,
      `<!doctype html><meta charset="utf-8"><title>${spec.id}</title><style>${css}</style>${spec.html}`,
    );
    execFileSync(
      chrome,
      [
        "--headless=new",
        "--no-sandbox",
        "--disable-gpu",
        "--no-pdf-header-footer",
        `--print-to-pdf=${join(root, "documents", `${spec.id}.pdf`)}`,
        html,
      ],
      { stdio: "ignore" },
    );
    writeFileSync(
      join(root, "cases", `${spec.id}.json`),
      `${JSON.stringify(toCase(split, spec), null, 2)}\n`,
    );
  }
}
rmSync(work, { force: true, recursive: true });
