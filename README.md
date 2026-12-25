# DocElla

DocElla reads a business document, pulls out its fields and tables, and checks every value against the page before a person signs it off. If the extracted total is really the subtotal, it says so and marks the right figure on the document.

![An invoice whose extracted total is wrong. DocElla marks the real total on the page and labels the field as a conflict.](docs/images/wrong-total.png)

## Try it without an API key

```sh
git clone https://github.com/garvj65/DocElla.git
cd DocElla
npm ci
npm run build
DEMO_MODE=true NODE_ENV=production FRONTEND_ORIGIN=http://localhost:3001 npm start -w @docella/backend
```

On Windows PowerShell, replace the last line with:

```powershell
$env:DEMO_MODE="true"; $env:NODE_ENV="production"; $env:FRONTEND_ORIGIN="http://localhost:3001"; npm start -w @docella/backend
```

Open `http://localhost:3001` and pick a sample. In demo mode the extracted answers are written in advance, and one is wrong on purpose. Reading the PDF, checking the answers and marking the page all run live. To use your own files, add a Groq key as described in [Local setup](#local-setup).

## How well the checking works

A model's mistakes are only dangerous when nobody notices them, so the evaluation measures that. It takes 23 invented documents with known answers, puts wrong values into them (a changed digit, a value from another field, an invented value, amounts swapped between rows) and counts how many DocElla refuses to verify.

|                                              | Version 1.0 | Version 1.1 |
| -------------------------------------------- | ----------- | ----------- |
| Wrong values flagged, 10 held-out documents  | 82 of 122   | 120 of 122  |
| Right values accepted, 10 held-out documents | 57 of 68    | 66 of 68    |
| Wrong values flagged, all 23 documents       | 182 of 253  | 241 of 253  |
| Right values accepted, all 23 documents      | 118 of 144  | 139 of 144  |

Run it with `npm run eval:grounding`. It needs no key. [evals/README.md](evals/README.md) explains the method and its limits, and has a second test that scores the live model.

Known misses: two values of the same kind inside running text with no label beside them (10 of the 12 missed values), and Hindi text from PDFs that leave out some vowel signs, which goes to a person for review.

## What it does

- **Extract:** upload a document, find its structure, extract fields and tables, inspect the evidence, edit, validate and export JSON.
- **Template review:** extract a text PDF into a fixed schema, review it and generate a finished PDF.
- **Create PDF:** fill in a form and get an editable or flattened PDF from a trusted template.

It is a TypeScript monorepo: React and Vite, Express, shared Zod contracts, Groq structured outputs, PDF.js, optional Azure Document Intelligence for scans, and pdf-lib.

## How a value gets its status

1. PDF.js text is rebuilt into lines and cells with their position on the page.
2. The field's label is looked up on the page, and the value beside or under it is read.
3. The extracted value is compared with that one.

| Status   | Meaning                                                                                 |
| -------- | --------------------------------------------------------------------------------------- |
| Verified | The value is in the document. If its label was found, it is the value at that label.    |
| Conflict | The label shows a different value, or the document gives two.                           |
| Review   | The value was not found, a date can be read two ways, or the PDF hides some characters. |
| Missing  | The document has no value for this field.                                               |
| Low OCR  | The value matches, but the scan was hard to read.                                       |

A table row is verified only when its cells sit on the same line. No model takes part in any of this.

## Supported inputs

The generic **Extract** workflow accepts validated files from these families:

- digital and scanned PDF
- JPEG, PNG, BMP, TIFF, and HEIF images
- DOCX
- XLSX
- PPTX
- HTML

Digital text PDFs use the local PDF.js path. Scanned PDFs, images, Office documents, and HTML require optional Azure Document Intelligence credentials.

The generic pipeline discovers bounded sections, scalar fields, repeatable values, and flat tables. Discovery prefers Groq JSON Schema output, can fall back to JSON Object Mode when provider-side generated JSON cannot satisfy the discovery schema, and always validates the resulting schema locally. Value extraction remains schema-constrained, locally validated, and batched for larger documents.

## Fixed schemas and PDF templates

Registered schemas:

- Job Application
- Basic Invoice

Each schema has a trusted server-side AcroForm template. Clients submit only public schema and template identifiers; they cannot provide filesystem paths, field mappings, template bytes, output paths, or output filenames.

## Architecture

```text
Browser
   |
   v
Express production service
   |-- compiled Vite frontend
   |-- GET /api/health
   |-- GET /api/schemas
   |-- POST /api/documents/extract
   |      file validation
   |      -> PDF.js or OCR/layout
   |      -> bounded schema discovery
   |      -> local schema validation
   |      -> batched strict value extraction
   |      -> deterministic evidence grounding
   |      -> reviewed JSON workflow
   |-- POST /api/extract
   |      fixed schema -> PDF.js -> Groq -> local grounding
   `-- POST /api/generate-pdf
          shared validation -> trusted template -> pdf-lib -> PDF download
```

Development runs Vite and Express separately. Production uses one same-origin Express process for the compiled frontend and API.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the trust and data-lifecycle boundaries.

## Prerequisites

- Node.js 24
- npm
- Git
- Docker only if you want to verify the production image locally

## Local setup

```powershell
git clone https://github.com/garvj65/DocElla.git
Set-Location .\DocElla
npm ci
Copy-Item .env.example .env
```

Set a backend-only Groq key in `.env`:

```env
GROQ_API_KEY=your-secret-key
```

For scanned PDFs, images, Office documents, and HTML, configure both optional Azure values:

```env
AZURE_DOCUMENT_INTELLIGENCE_ENDPOINT=https://your-resource.cognitiveservices.azure.com
AZURE_DOCUMENT_INTELLIGENCE_KEY=your-backend-secret
```

Never place provider keys in `VITE_*` variables or commit `.env`.

Start development:

```powershell
npm run dev
```

Development endpoints:

- Frontend: `http://localhost:5173`
- Backend: `http://localhost:3001`

## UI workflows

### 1. Extract any supported business document

1. Open the **Extract** workspace.
2. Choose or drop one supported document up to 10 MiB.
3. Click **Analyze document**.
4. Review the detected document type, confidence, warnings, fields, tables, and evidence.
5. Edit scalar, repeatable, and table values where needed.
6. Validate the edited values against the discovered schema.
7. Export schema-valid reviewed JSON.

PDF and browser-safe images render inline. Other formats use a controlled summary and grounded evidence rather than executing or embedding source content.

### 2. Review a fixed-schema PDF

1. Select a registered schema.
2. Upload one text-based PDF.
3. Click **Extract**.
4. Review per-field grounding and edit the values.
5. Validate the reviewed form.
6. Choose a trusted template and editable or flattened output.
7. Generate and download the reviewed PDF.

### 3. Create a PDF from a form

1. Select a registered schema and template.
2. Complete the dynamic form.
3. Choose editable or flattened output.
4. Generate and download the PDF.

Editable PDFs retain AcroForm fields. Flattened PDFs convert field appearances into page content.

## Generic extraction reliability

Generic schema discovery and value extraction are intentionally separate.

Discovery uses this recovery order:

```text
strict JSON Schema
   -> best-effort JSON Schema when the provider rejects strict generation
   -> JSON Object Mode when generated JSON cannot satisfy the discovery schema
   -> local Zod validation and one correction attempt
```

The fallback does **not** make provider output authoritative. A discovered schema is accepted only after local validation.

Value extraction is stricter: DocElla builds JSON Schemas from the validated discovered schema, splits larger documents into bounded extraction batches, validates every batch locally, and then validates the merged result again.

A provider-only smoke command is available for separating Groq/account configuration from DocElla logic:

```powershell
npm run smoke:groq -w @docella/backend
```

It sends no uploaded document content.

## Grounding and review

Generic review states are:

- `verified`
- `needs_review`
- `missing`
- `conflicting`
- `low_ocr_confidence`

Confidence is a review heuristic, not a factual probability. Important documents require human review. Editing does not recompute the original grounding; an independent **Edited** indicator shows which values changed.

## Privacy and security boundaries

- Uploads, extracted content, reviewed values, and generated PDFs remain in memory.
- DocElla does not persist documents in a database or object store.
- Extraction and generation responses use `Cache-Control: no-store`.
- Complete source text, prompts, raw provider responses, credentials, internal asset paths, and PDF field names are not returned to the frontend.
- Browser previews use local object URLs and are revoked when no longer needed.
- HTML and Office files are not executed by the frontend.
- Backend logs redact request and response bodies, cookies, authorization and API-key headers, uploaded bytes, prompts, source text, extracted values, generated bytes, and provider failed-generation payloads.
- CORS accepts the configured frontend origin and requests without an Origin header.
- Extraction and generation use separate process-local rate limits.
- Proxy trust is an explicit bounded hop count and defaults to disabled.

See [SECURITY.md](SECURITY.md), [docs/GENERIC_EXTRACTION.md](docs/GENERIC_EXTRACTION.md), and [docs/OPERATIONS.md](docs/OPERATIONS.md).

## Environment variables

Required backend variables:

- `FRONTEND_ORIGIN`
- `GROQ_API_KEY`, unless `DEMO_MODE=true`

Optional OCR/layout variables, configured together:

- `AZURE_DOCUMENT_INTELLIGENCE_ENDPOINT`
- `AZURE_DOCUMENT_INTELLIGENCE_KEY`
- `AZURE_DOCUMENT_INTELLIGENCE_TIMEOUT_MS`
- `AZURE_DOCUMENT_INTELLIGENCE_POLL_INTERVAL_MS`

Common operational variables:

- `NODE_ENV`
- `PORT`
- `LOG_LEVEL`
- `TRUST_PROXY_HOPS`
- `SHUTDOWN_TIMEOUT_MS`
- `GROQ_MODEL`
- `GROQ_TIMEOUT_MS`
- `GROQ_MAX_RETRIES`
- `GROQ_MAX_INPUT_CHARACTERS`
- `EXTRACT_RATE_LIMIT_WINDOW_MS` and `EXTRACT_RATE_LIMIT_MAX`
- `GENERATE_RATE_LIMIT_WINDOW_MS` and `GENERATE_RATE_LIMIT_MAX`

Development may set:

```env
VITE_API_BASE_URL=http://localhost:3001
```

The production image uses same-origin API requests.

## Verification

The main repository gate is:

```powershell
npm run format:check
npm run lint
npm run typecheck
npm test
npm run verify:release
```

Additional backend checks:

```powershell
npm run verify:templates -w @docella/backend
npm run smoke:groq -w @docella/backend
npm run smoke:mocked -w @docella/backend
npm run smoke:pdf-generation -w @docella/backend
npm run smoke:production -w @docella/backend
npm run eval:grounding
npm run check:browser
```

`check:browser` needs `CHROME_PATH` and drives the production build in demo mode through a real browser.

`verify:release` builds all workspaces, verifies the frontend production bundle, and runs the compiled same-origin production smoke without contacting Groq. Pull requests and pushes to `main` also run the production Docker build, startup, health, frontend, and non-root checks in GitHub Actions.

## Production Docker image

```powershell
docker build -t docella:v1 .

docker run --rm -p 3001:3001 `
  -e NODE_ENV=production `
  -e PORT=3001 `
  -e FRONTEND_ORIGIN=http://localhost:3001 `
  -e GROQ_API_KEY=$env:GROQ_API_KEY `
  -e TRUST_PROXY_HOPS=0 `
  docella:v1
```

Open `http://localhost:3001`. The image runs as a non-root user and exposes `/api/health`.

See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for provider-neutral deployment instructions.

## Known limitations

- No authentication, tenant isolation, database, or object-storage persistence.
- No background queue or resumable extraction jobs.
- No user-uploaded PDF templates.
- Generic schemas support flat primitive fields and flat repeated tables, not arbitrary nested objects.
- Generic extraction depends on model/provider reliability; local validation and fallbacks reduce failure modes but do not guarantee extraction success for every document.
- Legacy Office binaries, password-protected files, audio, video, executables, and proprietary binary formats are outside the supported boundary.
- Evidence is marked on the page for PDFs and images. Office and HTML files show it as text.
- Two values of the same kind inside running text, with no label beside them, can still be swapped without being noticed.
- Some PDFs leave out Hindi vowel signs. DocElla detects this and asks for review, but it cannot restore them.
- The evaluation documents are invented and printed from Chrome. Real scans and other PDF writers may behave differently.
- Rate limits are process-local and are not distributed across replicas.
- Grounding compares values with the document. It cannot tell whether the document itself is right.
- Standard PDF appearance fonts may reject unsupported characters safely.

## Workspace structure

```text
apps/frontend    React/Vite workspaces, review UI, previews, validation, downloads
apps/backend     Express API, layout/OCR, extraction, grounding, generation, production serving
packages/schemas Shared definitions, generic contracts, and runtime Zod builders
```

## Project status

Version 1.1.0. It runs locally or in Docker as one process. Accounts, storage, a job queue and rate limits shared between servers are outside its scope.

## Licence

[MIT](LICENSE)
