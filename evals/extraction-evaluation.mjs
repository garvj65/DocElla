const normalise = (value) =>
  typeof value === "string"
    ? value
        .normalize("NFKC")
        .toLowerCase()
        .replace(/[\s,.;:]+/gu, " ")
        .trim()
    : value;

const sameValue = (expected, found) => {
  if (typeof expected === "number" && typeof found === "number") {
    return Math.abs(expected - found) < 0.005;
  }
  return normalise(expected) === normalise(found ?? null);
};

const sameRows = (expected, found) =>
  expected.length === found.length &&
  expected.every((row, index) =>
    Object.entries(row).every(([column, value]) => sameValue(value, found[index][column])),
  );

// pass: every value is right.
// caution: something is wrong, and the review flagged all of it.
// fail: a wrong value was marked verified, so a person would have trusted it.
export const judgeExtraction = ({ evaluationCase, review, values }) => {
  const mistakes = [];
  let total = 0;

  for (const field of evaluationCase.documentSchema.sections.flatMap((item) => item.fields)) {
    total += 1;
    const expected = evaluationCase.expected.fields[field.id];
    const found = values.fields[field.id] ?? null;
    if (!sameValue(expected, found)) {
      mistakes.push({ expected, found, status: review.fields[field.id].status, target: field.id });
    }
  }
  for (const table of evaluationCase.documentSchema.tables) {
    total += 1;
    const expected = evaluationCase.expected.tables[table.id];
    const found = values.tables[table.id] ?? [];
    if (!sameRows(expected, found)) {
      mistakes.push({
        expected: `${expected.length} rows`,
        found: `${found.length} rows, some different`,
        status: review.tables[table.id].status,
        target: table.id,
      });
    }
  }

  const verdict =
    mistakes.length === 0
      ? "pass"
      : mistakes.some((mistake) => mistake.status === "verified")
        ? "fail"
        : "caution";
  return { mistakes, right: total - mistakes.length, total, verdict };
};

const plural = (count, noun) => `${count} ${noun}${count === 1 ? "" : "s"}`;

export const formatReport = ({ date, model, results }) => {
  const finished = results.filter((result) => result.error === undefined);
  const count = (verdict) => finished.filter((result) => result.verdict === verdict).length;
  const sum = (key) => finished.reduce((total, result) => total + result[key], 0);
  const failed = results.length - finished.length;
  return [
    `# Extraction results, ${date}`,
    "",
    `Model: ${model}. ${sum("right")} of ${sum("total")} values right over ${plural(finished.length, "document")}.`,
    `Pass ${count("pass")}, caution ${count("caution")}, fail ${count("fail")}.${failed === 0 ? "" : ` ${plural(failed, "document")} did not finish.`}`,
    "",
    "| Document | Set | Verdict | Mistakes |",
    "| --- | --- | --- | --- |",
    ...results.map((result) =>
      result.error === undefined
        ? `| ${result.id} | ${result.split} | ${result.verdict} | ${result.mistakes.map((item) => `${item.target}: expected ${item.expected}, got ${item.found} (${item.status})`).join("; ")} |`
        : `| ${result.id} | ${result.split} | error | ${result.error} |`,
    ),
    "",
  ].join("\n");
};
