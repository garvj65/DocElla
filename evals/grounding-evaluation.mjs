const numeric = new Set(["number", "currency"]);

const fieldsOf = (evaluationCase) =>
  evaluationCase.documentSchema.sections.flatMap((section) => section.fields);

const alterDigit = (text) =>
  text.replace(/[0-9](?=[^0-9]*$)/u, (digit) => String((Number(digit) + 3) % 10));

const alterText = (text) => {
  const words = text.split(" ");
  const last = words.length - 1;
  words[last] = [...words[last]].reverse().join("");
  const altered = words.join(" ");
  return altered === text ? `${text} Kumar` : altered;
};

const alterDate = (text) => {
  const date = new Date(`${text}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 3);
  return date.toISOString().slice(0, 10);
};

const alter = (valueType, value) => {
  if (numeric.has(valueType))
    return Math.round((value + 10 ** Math.floor(Math.log10(value))) * 100) / 100;
  if (valueType === "date") return alterDate(value);
  if (valueType === "email") return value.replace("@", "s@");
  if (/[0-9]/u.test(value)) return alterDigit(value);
  return alterText(value);
};

const invented = {
  currency: 7431,
  date: "2025-02-17",
  identifier: "ZX-90417",
  number: 7431,
  phone: "+91 70000 55555",
  text: "Zubin Traders",
};

const family = (valueType) => (numeric.has(valueType) ? "numeric" : valueType);

// Mistakes a model really makes: a slipped digit or word, a value copied from
// the wrong field of the same document, and a value for a field the document
// does not have.
export const buildWrongValues = (evaluationCase) => {
  const { fields: expected } = evaluationCase.expected;
  const fields = fieldsOf(evaluationCase);
  const wrong = [];

  for (const field of fields) {
    const value = expected[field.id];
    if (value === null) {
      wrong.push({ fieldId: field.id, kind: "invented", value: invented[field.valueType] });
      continue;
    }
    wrong.push({ fieldId: field.id, kind: "altered", value: alter(field.valueType, value) });

    const other = fields.find(
      (candidate) =>
        candidate.id !== field.id &&
        family(candidate.valueType) === family(field.valueType) &&
        expected[candidate.id] !== null &&
        expected[candidate.id] !== value,
    );
    if (other !== undefined) {
      wrong.push({ fieldId: field.id, kind: "swapped", value: expected[other.id] });
    }
  }
  return wrong;
};

export const summarise = (outcomes) => {
  const summary = {};
  for (const { kind, status } of outcomes) {
    summary[kind] ??= { good: 0, total: 0 };
    summary[kind].total += 1;
    const accepted = status === "verified";
    if (kind === "correct" || kind === "correct table" ? accepted : !accepted) {
      summary[kind].good += 1;
    }
  }
  return summary;
};

const withField = (values, fieldId, value) => ({
  ...values,
  fields: { ...values.fields, [fieldId]: value },
});

export const evaluateCase = async ({ evaluationCase, bytes, layoutProvider, groundingService }) => {
  const layout = await layoutProvider.analyze({
    bytes,
    filename: `${evaluationCase.id}.pdf`,
    mediaType: "application/pdf",
    sourceFormat: "pdf",
  });
  const ground = (values) =>
    groundingService.ground({
      documentSchema: evaluationCase.documentSchema,
      inputTruncated: false,
      layout,
      values,
    }).review;
  const outcomes = [];
  const record = (kind, target, status, value) => {
    outcomes.push({ caseId: evaluationCase.id, kind, status, target, value });
  };

  const { expected } = evaluationCase;
  const conflicts = new Set(evaluationCase.conflict ?? []);
  const review = ground(expected);
  for (const [fieldId, value] of Object.entries(expected.fields)) {
    if (value === null) continue;
    record(
      conflicts.has(fieldId) ? "contradiction" : "correct",
      fieldId,
      review.fields[fieldId].status,
      value,
    );
  }
  for (const item of buildWrongValues(evaluationCase)) {
    record(
      item.kind,
      item.fieldId,
      ground(withField(expected, item.fieldId, item.value)).fields[item.fieldId].status,
      item.value,
    );
  }

  for (const table of evaluationCase.documentSchema.tables) {
    const rows = expected.tables[table.id];
    record("correct table", table.id, review.tables[table.id].status, rows.length);
    const column = [...table.columns].reverse().find((item) => numeric.has(item.valueType));
    const rowIndex = rows.findIndex((row) => row[column.id] !== null);
    const altered = rows.map((row, index) =>
      index === rowIndex ? { ...row, [column.id]: alter(column.valueType, row[column.id]) } : row,
    );
    record(
      "altered table cell",
      table.id,
      ground({ ...expected, tables: { ...expected.tables, [table.id]: altered } }).tables[table.id]
        .status,
      altered[rowIndex][column.id],
    );

    const other = rows.findIndex(
      (row, index) =>
        index !== rowIndex &&
        row[column.id] !== null &&
        row[column.id] !== rows[rowIndex][column.id],
    );
    if (other < 0) continue;
    const swapped = rows.map((row, index) => {
      if (index === rowIndex) return { ...row, [column.id]: rows[other][column.id] };
      if (index === other) return { ...row, [column.id]: rows[rowIndex][column.id] };
      return row;
    });
    record(
      "swapped table cells",
      table.id,
      ground({ ...expected, tables: { ...expected.tables, [table.id]: swapped } }).tables[table.id]
        .status,
      rows[other][column.id],
    );
  }
  return outcomes;
};
