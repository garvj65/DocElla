# Evaluation

Two questions, measured separately.

## Does the review catch wrong values?

```sh
npm run eval:grounding
npm run eval:grounding -- --split=dev --failures
```

No model and no key are needed. For each document the script submits the right answers, then one wrong answer at a time:

| Kind                | Example                                              |
| ------------------- | ---------------------------------------------------- |
| altered             | 17,850 becomes 27,850, or a date moves by three days |
| swapped             | the subtotal is given as the total                   |
| invented            | a value for a field the document does not have       |
| altered table cell  | one amount in a row changes                          |
| swapped table cells | two rows trade amounts                               |
| contradiction       | the document gives two different totals              |

A right value counts when its status is `verified`. A wrong value counts when it is anything else.

`npm run eval:grounding -- --check` fails if a score drops below `baseline.json`. CI runs it.

### Development and held-out documents

`cases-dev.mjs` holds the documents used while writing the code. `cases-holdout.mjs` holds ten that were not. The rule: when a held-out document exposes a bug and the bug is fixed, that document moves to the development set and a new one replaces it.

This happened three times. On the first run with ten untouched documents, version 1.1 flagged 111 of 118 wrong values and accepted 61 of 66 right ones, against 80 and 54 for version 1.0. A payslip, an offer letter and an insurance letter then moved over. Moving the offer letter also made the held-out set easier, because it is running text and its misses remain. That is why the main README also reports the score over all 23 documents.

### Limits

The documents are invented by the author of the code and printed from Chrome. They are not scans, and 23 is a small number. The score says how the checks behave on clean digital PDFs, not on every document.

## Does the model extract the right values?

```sh
GROQ_API_KEY=your-key npm run eval:extraction
```

This sends the same documents to the configured Groq model and writes a report to `results/`.

- **pass:** every value is right.
- **caution:** something is wrong, and the review flagged all of it.
- **fail:** a wrong value was marked verified, so a person would have trusted it.

No result is published yet.

## Changing the documents

Edit `cases-dev.mjs` or `cases-holdout.mjs`, then:

```sh
CHROME_PATH=/path/to/chrome node evals/generate-documents.mjs
node evals/build-samples.mjs
```

The page and its answer key come from the same entry.
